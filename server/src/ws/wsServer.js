import { WebSocket, WebSocketServer } from 'ws';
import { prisma } from '../config/prisma.js';

const REPLAY_BATCH_SIZE = 200;
const MAX_LIVE_BUFFER = 1000;

function serializeBallEvent(ball) {
  return JSON.stringify({
    type: 'ball',
    seq: ball.sequenceNumber,
    ball,
  });
}

function serializeChatEvent(message) {
  return JSON.stringify({
    type: 'chat',
    message,
  });
}

function serializeCommentaryEvent(commentary) {
  return JSON.stringify({
    type: 'commentary',
    commentary,
  });
}

function serializeInningsSummaryEvent(summary) {
  return JSON.stringify({
    type: 'innings_summary',
    summary,
  });
}

function parseConnectionParams(requestUrl) {
  const url = new URL(requestUrl || '/', 'http://localhost');
  const matchId = url.searchParams.get('matchId')?.trim() || '';
  const sinceParam = url.searchParams.get('since');

  if (!matchId || matchId.length > 64) {
    return { error: 'Invalid or missing matchId' };
  }

  if (sinceParam !== null && !/^\d+$/.test(sinceParam)) {
    return { error: 'Query parameter "since" must be a non-negative integer' };
  }

  return {
    matchId,
    since: sinceParam === null ? 0 : Number(sinceParam),
  };
}

/**
 * Create and attach a WebSocket server at /ws with ordered replay-to-live handoff.
 */
export function createMatchWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const subscribersByMatch = new Map();

  function addSubscriber(matchId, client) {
    if (!subscribersByMatch.has(matchId)) {
      subscribersByMatch.set(matchId, new Set());
    }
    subscribersByMatch.get(matchId).add(client);
  }

  function removeSubscriber(matchId, client) {
    const set = subscribersByMatch.get(matchId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) {
      subscribersByMatch.delete(matchId);
    }
  }

  function sendBallToClient(client, ball) {
    if (client.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    if (ball.sequenceNumber <= client.lastSentSeq) {
      return true;
    }
    client.ws.send(serializeBallEvent(ball));
    client.lastSentSeq = ball.sequenceNumber;
    return true;
  }

  /**
   * Broadcast a committed ball to all clients watching matchId.
   */
  function broadcastBall(matchId, ball) {
    const subscribers = subscribersByMatch.get(matchId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    for (const client of subscribers) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        removeSubscriber(matchId, client);
        continue;
      }

      if (client.state === 'REPLAYING') {
        if (client.liveBuffer.length >= MAX_LIVE_BUFFER) {
          removeSubscriber(matchId, client);
          client.ws.close(1013, 'Client replay buffer overflow');
          continue;
        }
        client.liveBuffer.push(ball);
      } else {
        sendBallToClient(client, ball);
      }
    }
  }

  /**
   * Broadcast a persisted chat message to all connected clients watching matchId.
   * Does not affect ball sequence numbers or replay buffers.
   */
  function broadcastChat(matchId, message) {
    const subscribers = subscribersByMatch.get(matchId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    const payload = serializeChatEvent(message);
    for (const client of subscribers) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        removeSubscriber(matchId, client);
        continue;
      }
      client.ws.send(payload);
    }
  }

  /**
   * Broadcast generated ball commentary without altering ball sequence numbers.
   */
  function broadcastCommentary(matchId, commentary) {
    const subscribers = subscribersByMatch.get(matchId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    const payload = serializeCommentaryEvent(commentary);
    for (const client of subscribers) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        removeSubscriber(matchId, client);
        continue;
      }
      client.ws.send(payload);
    }
  }

  /**
   * Broadcast an AI innings summary when an innings concludes.
   */
  function broadcastInningsSummary(matchId, summary) {
    const subscribers = subscribersByMatch.get(matchId);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    const payload = serializeInningsSummaryEvent(summary);
    for (const client of subscribers) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        removeSubscriber(matchId, client);
        continue;
      }
      client.ws.send(payload);
    }
  }

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (ws, req) => {
    const params = parseConnectionParams(req.url);
    if (params.error) {
      ws.close(1008, params.error);
      return;
    }

    const { matchId, since } = params;

    let registeredClient = null;
    try {
      const match = await prisma.match.findUnique({
        where: { id: matchId },
        select: { id: true },
      });

      if (!match) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(1008, `Match not found: ${matchId}`);
        }
        return;
      }

      if (ws.readyState !== WebSocket.OPEN) {
        return;
      }

      // Register BEFORE querying balls so deliveries committed during replay are buffered
      const client = {
        ws,
        matchId,
        state: 'REPLAYING',
        lastSentSeq: since,
        liveBuffer: [],
      };
      registeredClient = client;

      addSubscriber(matchId, client);

      ws.on('close', () => removeSubscriber(matchId, client));
      ws.on('error', () => removeSubscriber(matchId, client));

      // Replay committed balls in ascending sequence order
      let cursor = since;
      while (ws.readyState === WebSocket.OPEN) {
        const batch = await prisma.ball.findMany({
          where: {
            matchId,
            sequenceNumber: { gt: cursor },
          },
          orderBy: { sequenceNumber: 'asc' },
          take: REPLAY_BATCH_SIZE,
        });

        if (batch.length === 0) {
          break;
        }

        for (const ball of batch) {
          if (!sendBallToClient(client, ball)) {
            removeSubscriber(matchId, client);
            return;
          }
          cursor = ball.sequenceNumber;
        }

        if (batch.length < REPLAY_BATCH_SIZE) {
          break;
        }
      }

      if (ws.readyState !== WebSocket.OPEN) {
        removeSubscriber(matchId, client);
        return;
      }

      // Synchronously drain liveBuffer and switch to LIVE without yielding the event loop
      client.liveBuffer.sort((a, b) => a.sequenceNumber - b.sequenceNumber);
      for (const bufferedBall of client.liveBuffer) {
        if (!sendBallToClient(client, bufferedBall)) {
          removeSubscriber(matchId, client);
          return;
        }
      }
      client.liveBuffer = [];
      client.state = 'LIVE';
    } catch (err) {
      if (registeredClient) {
        removeSubscriber(matchId, registeredClient);
      }
      console.error('[WS] Connection error:', err.message);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, 'Internal server error');
      }
    }
  });

  return {
    wss,
    broadcastBall,
    broadcastChat,
    broadcastCommentary,
    broadcastInningsSummary,
    close() {
      for (const client of wss.clients) {
        client.terminate();
      }
      return new Promise((resolve) => wss.close(resolve));
    },
  };
}
