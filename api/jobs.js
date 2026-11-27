const strip = h => (h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 3000);
const REG = { in: ['in'], eu: ['gb', 'de'], nl: ['nl'], it: ['it'], us: ['us'] };
const REMOTE = { eu: /europe|emea|worldwide|anywhere/i, us: /usa|united states|america|worldwide|anywhere/i };
const EXCLUDE = /data analy(st|sis|tics)/i;
const words = x => x.split(/\s+/).map(w => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);

const adzuna = async (c, q, where) => {
  const { ADZUNA_ID: id, ADZUNA_KEY: key } = process.env;
  if (!id || !key) throw new Error('Adzuna keys are not set in Vercel (ADZUNA_ID and ADZUNA_KEY). Add them, then redeploy.');
  const d = await fetch(`https://api.adzuna.com/v1/api/jobs/${c}/search/1?app_id=${id}&app_key=${key}&results_per_page=50&sort_by=date&what_or=${encodeURIComponent(q)}${where ? '&where=' + encodeURIComponent(where) : ''}`).then(r => r.json());
  if (!Array.isArray(d.results)) throw new Error('Adzuna error: ' + (d.display || d.exception || 'bad response, check your keys or daily limit'));
  return d.results.map(j => ({ id: 'az' + j.id, src: 'Adzuna ' + c.toUpperCase(), title: j.title, company: j.company?.display_name, loc: j.location?.display_name, url: j.redirect_url, desc: strip(j.description) }));
};
const remotive = async (fits, re) => {
  const d = await fetch('https://remotive.com/api/remote-jobs?limit=300').then(r => r.json());
  return (d.jobs || []).filter(j => re.test(j.candidate_required_location || '') && fits(j.title || '')).map(j => ({ id: 'rm' + j.id, src: 'Remotive', title: j.title, company: j.company_name, loc: j.candidate_required_location, url: j.url, desc: strip(j.description) }));
};
const arbeitnow = async fits => {
  const d = await fetch('https://www.arbeitnow.com/api/job-board-api').then(r => r.json());
  return (d.data || []).filter(j => fits(j.title || '')).map(j => ({ id: 'an' + j.slug, src: 'Arbeitnow', title: j.title, company: j.company_name, loc: j.location, url: j.url, desc: strip(j.description) }));
};
const interleave = a => { const o = []; for (let i = 0; a.some(x => i < x.length); i++) a.forEach(x => x[i] && o.push(x[i])); return o; };

module.exports = async (req, res) => {
  const roles = String(req.query.q || 'pricing analyst').split(/[,;\n]/).map(s => s.trim().toLowerCase()).filter(Boolean).slice(0, 10);
  const r = REG[req.query.r] ? req.query.r : 'eu';
  const where = String(req.query.w || '').slice(0, 60);
  const fits = t => roles.some(x => words(x).every(w => new RegExp('\\b' + w + '\\b', 'i').test(t)));
  const tasks = [];
  const bag = [...new Set(roles.flatMap(words))].join(' ');
  for (const c of REG[r]) tasks.push(adzuna(c, bag, where));
  if (REMOTE[r]) tasks.push(remotive(fits, REMOTE[r]));
  if (r === 'eu') tasks.push(arbeitnow(fits));
  const settled = await Promise.allSettled(tasks);
  const lists = settled.map(x => (x.status === 'fulfilled' ? x.value : []));
  const errs = settled.filter(x => x.status === 'rejected').map(x => String(x.reason && x.reason.message || x.reason));
  const seen = new Set();
  const out = interleave(lists).filter(j => {
    const k = (j.company + '|' + j.title).toLowerCase();
    if (EXCLUDE.test(j.title) || !fits(j.title) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!out.length && errs.length) return res.status(502).json({ error: errs.find(e => e.includes('Adzuna')) || errs[0] });
  res.setHeader('Cache-Control', 's-maxage=900');
  res.json(out.slice(0, 100));
};
