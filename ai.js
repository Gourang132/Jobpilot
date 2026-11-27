const SYS = {
  match: `You score how well a candidate fits a job. Use ONLY the candidate text. Be strict: 90+ only if nearly every requirement is evidenced. Return ONLY JSON: {"score":0-100,"reasons":["..."],"missing":["..."]}`,
  kit: `You tailor a resume for one job. Use ONLY facts present in the candidate text: never invent skills, employers, dates, titles or metrics. Select the most relevant bullets, reorder, and mirror the job's keywords where the candidate truly has them. Return ONLY JSON: {"resume_markdown":"full tailored resume in markdown","email_subject":"","email_body":"under 120 words, specific to the role, no fluff"}`
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.APP_PASSCODE || req.headers['x-pass'] !== process.env.APP_PASSCODE)
    return res.status(401).json({ error: 'Wrong access code' });
  const { task, candidate, job } = req.body || {};
  if (!SYS[task] || !candidate || !job) return res.status(400).json({ error: 'Missing resume or job' });
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYS[task] }] },
      contents: [{ role: 'user', parts: [{ text: `CANDIDATE:\n${candidate.slice(0, 12000)}\n\nJOB:\n${job.slice(0, 6000)}` }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: task === 'kit' ? 4000 : 1500 }
    })
  });
  const d = await r.json();
  if (r.status === 429) return res.status(429).json({ error: 'Rate limit, retrying' });
  if (!r.ok) return res.status(500).json({ error: d.error?.message || 'API error' });
  const t = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').replace(/```json|```/g, '').trim();
  try { res.json(JSON.parse(t)); } catch { res.status(500).json({ error: 'Bad model output, try again' }); }
};
