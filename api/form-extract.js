// Vercel serverless function at /api/form-extract.js - the "upload a
// filled paper form" feature. See api/_lib/formExtractHandler.js.
//   action "upload-urls": signed upload URLs for the uploaded_forms bucket
//   action "extract":     reads the uploaded pages and returns field values

import { handleFormExtract } from './_lib/formExtractHandler.js';

// Reading a 4-page form takes two model calls, plus up to one short
// rate-limit wait - comfortably over Vercel's 10s default.
export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const result = await handleFormExtract(req.body, { groqApiKey: process.env.GROQ_API_KEY });
    return res.status(200).json(result);
  } catch (error) {
    console.error('Form extract error:', error);
    return res.status(error.status || 500).json({ error: error.message || 'Request failed' });
  }
}
