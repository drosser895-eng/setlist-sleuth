import React, { useState, useEffect } from 'react';
import { CATBOT_KNOWLEDGE, getAnswer, getContextualMessage, getContextTips } from '../data/CatBotKnowledge';

/**
 * CatBotPanel - Interactive chat panel with Q&A
 * 
 * Props:
 *   - isOpen: boolean (show/hide panel)
 *   - onClose: function (called when user closes panel)
 *   - view: string (current route for contextual tips)
 * 
 * Features:
 *   - Quick reply buttons
 *   - Contextual messages based on current view
 *   - Display of full answers with formatting
 *   - Search/filter functionality
 *   - No external API calls (all static content)
 */

const CatBotPanel = ({ isOpen, onClose, view = 'dashboard' }) => {
  const [selectedQuestion, setSelectedQuestion] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Get contextual message for current view
  const contextMessage = getContextualMessage(view);
  const contextTips = getContextTips(view);

  // Get all available questions
  const allQuestions = Object.keys(CATBOT_KNOWLEDGE.answers);
  const filteredQuestions = allQuestions.filter(
    (q) =>
      q.toLowerCase().includes(searchQuery.toLowerCase()) ||
      CATBOT_KNOWLEDGE.answers[q].body.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleQuestionClick = (question) => {
    setSelectedQuestion(question);
  };

  if (!isOpen) return null;

  const selectedAnswer = selectedQuestion ? getAnswer(selectedQuestion) : null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '120px',
        right: '20px',
        width: '350px',
        maxHeight: '600px',
        background: 'linear-gradient(135deg, rgba(0,0,0,0.95) 0%, rgba(10,0,0,0.9) 100%)',
        border: '2px solid #ff0055',
        borderRadius: '15px',
        boxShadow: '0 0 40px rgba(255,0,85,0.3), inset 0 0 20px rgba(255,0,85,0.1)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 1000,
        overflow: 'hidden',
        animation: 'slideUp 0.4s ease-out',
        fontFamily: 'Inter, sans-serif',
        color: '#fff',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '15px',
          background: 'linear-gradient(90deg, #ff0055 0%, #ff3366 100%)',
          color: '#fff',
          fontWeight: 'bold',
          fontSize: '1.1em',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span>🐱 CatBot Assistant</span>
        <button
          onClick={onClose}
          style={{
            background: 'rgba(255,255,255,0.2)',
            border: 'none',
            color: '#fff',
            fontSize: '1.2em',
            cursor: 'pointer',
            padding: '5px 10px',
            borderRadius: '5px',
            transition: 'all 0.2s',
          }}
          onMouseOver={(e) => (e.target.style.background = 'rgba(255,255,255,0.4)')}
          onMouseOut={(e) => (e.target.style.background = 'rgba(255,255,255,0.2)')}
        >
          ✕
        </button>
      </div>

      {/* Content Area - Scrollable */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '15px',
          display: 'flex',
          flexDirection: 'column',
          gap: '15px',
        }}
      >
        {!selectedQuestion ? (
          <>
            {/* Contextual Welcome Message */}
            <div
              style={{
                background: 'rgba(0,255,0,0.1)',
                border: '1px solid #0f0',
                borderRadius: '8px',
                padding: '12px',
                fontSize: '0.9em',
                color: '#0f0',
                textAlign: 'center',
              }}
            >
              {contextMessage}
            </div>

            {/* Context Tips */}
            {contextTips.length > 0 && (
              <div
                style={{
                  background: 'rgba(255,204,0,0.1)',
                  border: '1px solid #ffcc00',
                  borderRadius: '8px',
                  padding: '12px',
                  fontSize: '0.85em',
                  color: '#ffcc00',
                }}
              >
                <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>💡 Tips for this screen:</div>
                <ul style={{ margin: 0, paddingLeft: '20px' }}>
                  {contextTips.map((tip, i) => (
                    <li key={i} style={{ marginBottom: '5px' }}>
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Search Box */}
            <input
              type="text"
              placeholder="Search questions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '10px',
                background: '#1a1a1a',
                border: '1px solid #ff0055',
                borderRadius: '5px',
                color: '#fff',
                fontSize: '0.9em',
                boxSizing: 'border-box',
              }}
            />

            {/* Quick Replies Section */}
            {searchQuery === '' ? (
              <>
                <div style={{ fontSize: '0.9em', fontWeight: 'bold', color: '#ffcc00' }}>
                  Quick Replies:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {CATBOT_KNOWLEDGE.quickReplies.map((reply) => (
                    <button
                      key={reply}
                      onClick={() => handleQuestionClick(reply)}
                      style={{
                        padding: '10px',
                        background: '#1a1a1a',
                        border: '1px solid #ffcc00',
                        borderRadius: '5px',
                        color: '#ffcc00',
                        cursor: 'pointer',
                        fontSize: '0.9em',
                        fontWeight: '500',
                        transition: 'all 0.2s',
                        textAlign: 'left',
                      }}
                      onMouseOver={(e) => {
                        e.target.style.background = '#ffcc00';
                        e.target.style.color = '#000';
                      }}
                      onMouseOut={(e) => {
                        e.target.style.background = '#1a1a1a';
                        e.target.style.color = '#ffcc00';
                      }}
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                {/* Search Results */}
                <div style={{ fontSize: '0.9em', color: '#aaa' }}>
                  Found {filteredQuestions.length} results:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {filteredQuestions.map((question) => (
                    <button
                      key={question}
                      onClick={() => handleQuestionClick(question)}
                      style={{
                        padding: '10px',
                        background: '#1a1a1a',
                        border: '1px solid #0099ff',
                        borderRadius: '5px',
                        color: '#0099ff',
                        cursor: 'pointer',
                        fontSize: '0.85em',
                        fontWeight: '500',
                        transition: 'all 0.2s',
                        textAlign: 'left',
                      }}
                      onMouseOver={(e) => {
                        e.target.style.background = '#0099ff';
                        e.target.style.color = '#000';
                      }}
                      onMouseOut={(e) => {
                        e.target.style.background = '#1a1a1a';
                        e.target.style.color = '#0099ff';
                      }}
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {/* Answer Display */}
            {selectedAnswer && (
              <div>
                <button
                  onClick={() => setSelectedQuestion(null)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#0099ff',
                    cursor: 'pointer',
                    fontSize: '0.9em',
                    marginBottom: '10px',
                    padding: 0,
                  }}
                >
                  ← Back to Questions
                </button>

                <div
                  style={{
                    background: 'rgba(0,153,255,0.1)',
                    border: '1px solid #0099ff',
                    borderRadius: '8px',
                    padding: '15px',
                  }}
                >
                  <div style={{ fontSize: '1.1em', fontWeight: 'bold', color: '#0099ff', marginBottom: '10px' }}>
                    {selectedAnswer.title}
                  </div>
                  <div
                    style={{
                      fontSize: '0.85em',
                      lineHeight: '1.6',
                      color: '#ddd',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {selectedAnswer.body}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div
        style={{
          padding: '12px 15px',
          borderTop: '1px solid #333',
          fontSize: '0.75em',
          color: '#666',
          textAlign: 'center',
        }}
      >
        💬 CatBot • No external calls • Always available
      </div>

      {/* CSS Animations */}
      <style>{`
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
};

export default CatBotPanel;
