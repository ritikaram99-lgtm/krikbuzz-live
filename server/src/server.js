import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { ensureDemoMatch } from './services/matchService.js';
import { setChatBroadcaster } from './services/chatService.js';
import { generateAndPersistCommentary } from './services/commentaryService.js';
import { generateInningsSummary } from './services/inningsSummaryService.js';
import { startSimulator, stopAllSimulators } from './services/simulatorService.js';
import { createMatchWebSocketServer } from './ws/wsServer.js';

const httpServer = http.createServer(app);
const wsServer = createMatchWebSocketServer(httpServer);
setChatBroadcaster((matchId, message) => {
  wsServer.broadcastChat(matchId, message);
});

async function start() {
  await ensureDemoMatch();

  httpServer.listen(env.port, () => {
    console.log(`Krikbuzz Live API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  await startSimulator({
    onBallCommitted: (ball, match) => {
      wsServer.broadcastBall(ball.matchId, ball);
      // Fire-and-forget async commentary so AI latency never blocks ball delivery
      void generateAndPersistCommentary(ball, match, {
        broadcastFn: (mId, commentary) => wsServer.broadcastCommentary(mId, commentary),
      });

      const inningsEnded =
        match.wickets >= 10 || match.legalBalls >= match.totalOvers * 6;
      if (inningsEnded) {
        void generateInningsSummary(match, {
          broadcastFn: (mId, summary) => wsServer.broadcastInningsSummary(mId, summary),
        });
      }
    },
  });
}

async function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down server...`);
  stopAllSimulators();
  await wsServer.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
