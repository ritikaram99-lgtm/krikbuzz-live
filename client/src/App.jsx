import { useState } from 'react';
import AppLayout from './components/AppLayout.jsx';
import FloatingCricketAI from './components/FloatingCricketAI.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import MatchCentrePage from './pages/MatchCentrePage.jsx';
import PredictionsPage from './pages/PredictionsPage.jsx';
import LeaderboardPage from './pages/LeaderboardPage.jsx';
import FanArenaPage from './pages/FanArenaPage.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('match-centre');
  const [selectedMatchId, setSelectedMatchId] = useState(null);
  const [isLive, setIsLive] = useState(false);

  return (
    <AuthProvider>
      <AppLayout activeTab={activeTab} onTabChange={setActiveTab} isLive={isLive}>
        {activeTab === 'match-centre' && (
          <MatchCentrePage
            preferredMatchId={selectedMatchId}
            onMatchSelected={setSelectedMatchId}
            onLiveStatusChange={setIsLive}
          />
        )}

        {activeTab === 'predictions' && (
          <PredictionsPage
            preferredMatchId={selectedMatchId}
            onMatchSelected={setSelectedMatchId}
          />
        )}

        {activeTab === 'leaderboard' && <LeaderboardPage />}

        {activeTab === 'fan-arena' && (
          <FanArenaPage
            preferredMatchId={selectedMatchId}
            onMatchSelected={setSelectedMatchId}
          />
        )}
      </AppLayout>

      <FloatingCricketAI matchId={selectedMatchId} />
    </AuthProvider>
  );
}
