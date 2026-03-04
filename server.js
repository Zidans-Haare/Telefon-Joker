// =============================================================================
// TELEFONJOKER — AI Phone Call Agent Server
// =============================================================================
// Setup:
//   1. cp .env.example .env  →  fill in VAPI_API_KEY and VAPI_PHONE_NUMBER_ID
//   2. npm install
//   3. npm run build         →  builds the React client into dist/
//   4. npm start             →  serves everything on http://localhost:3000
//
// Dev mode (hot reload):
//   npm run dev              →  runs nodemon + Vite dev server concurrently
//
// Getting your VAPI credentials:
//   - VAPI_API_KEY:          https://dashboard.vapi.ai → API Keys
//   - VAPI_PHONE_NUMBER_ID:  https://dashboard.vapi.ai → Phone Numbers → buy/import a number → copy its ID
//
// VAPI docs: https://docs.vapi.ai
// =============================================================================

require('dotenv').config();

const express = require('express');
const axios = require('axios');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const VAPI_BASE_URL = 'https://api.vapi.ai';

app.use(cors());
app.use(express.json());

// Serve built React app (production)
app.use(express.static(path.join(__dirname, 'dist')));

// ---------------------------------------------------------------------------
// POST /api/initiate-call
// Body: { phoneNumber: string (E.164), intent: string }
// Returns: { callId: string }
// ---------------------------------------------------------------------------
app.post('/api/initiate-call', async (req, res) => {
  const { phoneNumber, intent } = req.body;

  if (!phoneNumber || !intent) {
    return res.status(400).json({ error: 'phoneNumber and intent are required' });
  }

  if (!process.env.VAPI_API_KEY) {
    return res.status(500).json({ error: 'VAPI_API_KEY is not configured on the server' });
  }

  if (!process.env.VAPI_PHONE_NUMBER_ID) {
    return res.status(500).json({ error: 'VAPI_PHONE_NUMBER_ID is not configured on the server' });
  }

  const systemPrompt =
    `You are a helpful phone assistant calling on behalf of a user.\n\n` +
    `Your goal: ${intent}\n\n` +
    `Be polite, concise, and human-sounding. Ask clarifying questions if needed.\n` +
    `Confirm all details before ending the call.\n` +
    `When done, summarize what was accomplished.`;

  const intentPreview = intent.length > 60 ? intent.slice(0, 60) + '...' : intent;
  const firstMessage = `Hello! I'm calling to help with the following: ${intentPreview}. Am I reaching the right person?`;

  try {
    const response = await axios.post(
      `${VAPI_BASE_URL}/call/phone`,
      {
        phoneNumberId: process.env.VAPI_PHONE_NUMBER_ID,
        customer: {
          number: phoneNumber,
        },
        assistant: {
          model: {
            provider: 'anthropic',
            model: 'claude-sonnet-4-20250514',
            messages: [
              {
                role: 'system',
                content: systemPrompt,
              },
            ],
            maxTokens: 1000,
            temperature: 0.7,
          },
          voice: {
            provider: '11labs',
            voiceId: 'rachel',
          },
          firstMessage,
          endCallFunctionEnabled: true,
          endCallMessage: 'Thank you, goodbye!',
          recordingEnabled: true,
          transcriber: {
            provider: 'deepgram',
            model: 'nova-2',
            language: 'en',
          },
        },
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.VAPI_API_KEY}`,
          'Content-Type': 'application/json',
        },
      }
    );

    res.json({ callId: response.data.id });
  } catch (error) {
    const message =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message;
    const status = error.response?.status || 500;
    console.error('[VAPI initiate-call error]', status, message);
    res.status(status).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// GET /api/call-status/:callId
// Returns: { status, transcript, summary, outcome, endedReason }
// ---------------------------------------------------------------------------
app.get('/api/call-status/:callId', async (req, res) => {
  const { callId } = req.params;

  if (!process.env.VAPI_API_KEY) {
    return res.status(500).json({ error: 'VAPI_API_KEY is not configured on the server' });
  }

  try {
    const response = await axios.get(`${VAPI_BASE_URL}/call/${callId}`, {
      headers: {
        Authorization: `Bearer ${process.env.VAPI_API_KEY}`,
      },
    });

    const call = response.data;
    const { status, endedReason } = call;

    // --- Extract transcript ---
    // VAPI returns transcript in different places depending on version/state
    let transcript = null;

    if (call.artifact?.transcript) {
      // Plain string transcript from artifact
      transcript = call.artifact.transcript;
    } else if (typeof call.transcript === 'string' && call.transcript.trim()) {
      transcript = call.transcript;
    } else if (Array.isArray(call.messages) && call.messages.length > 0) {
      // Build from messages array: [{ role, message, time }]
      transcript = call.messages
        .filter((m) => m.role && m.message)
        .map((m) => `${m.role.toUpperCase()}: ${m.message}`)
        .join('\n');
    }

    // --- Extract summary ---
    let summary = null;
    if (call.analysis?.summary) {
      summary = call.analysis.summary;
    } else if (call.summary) {
      summary = call.summary;
    }

    // --- Determine outcome ---
    let outcome = null;
    if (status === 'ended') {
      const reason = endedReason || '';

      const FAILURE_REASONS = [
        'no-answer',
        'busy',
        'failed',
        'voicemail',
        'machine-detected-speech-too-short',
        'exceeded-max-duration',
        'pipeline-error',
      ];

      const AMBIGUOUS_REASONS = [
        'customer-ended-call', // customer hung up — might be success or failure
      ];

      if (FAILURE_REASONS.some((r) => reason.includes(r))) {
        outcome = { success: false, reason };
      } else if (reason === '' || reason === 'assistant-ended-call' || reason === 'assistant-ended-call-with-hangup-task') {
        outcome = { success: true, reason };
      } else if (AMBIGUOUS_REASONS.some((r) => reason.includes(r))) {
        // Assume success if customer ended naturally and there's a transcript
        outcome = { success: !!transcript, reason };
      } else {
        outcome = { success: null, reason };
      }
    } else if (status === 'failed') {
      outcome = { success: false, reason: endedReason || 'call-failed' };
    }

    res.json({ status, transcript, summary, outcome, endedReason });
  } catch (error) {
    const message =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message;
    const status = error.response?.status || 500;
    console.error('[VAPI call-status error]', status, message);
    res.status(status).json({ error: message });
  }
});

// Fallback — serve React app for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n  TELEFONJOKER server running → http://localhost:${PORT}\n`);
});
