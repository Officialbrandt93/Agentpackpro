// GET /api/order?s=cs_...  Asks Stripe what was paid for and returns only that.
// Needs the STRIPE_ORDERS_KEY environment variable (restricted key, read-only on Checkout Sessions).
const NAMES = {
  starter: 'claude agents starter',
  complete: 'claude agents complete',
  marketing: '4 marketing playbooks',
  business: '8 business playbooks'
};
const LINKS = { marketing: '/marketing-playbooks-z6p2c7yfj4/', business: '/business-playbooks-k9t5g3bxs8/' };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const s = String((req.query && req.query.s) || '');
  if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(s)) return res.status(400).json({ ok: false });
  const key = process.env.STRIPE_ORDERS_KEY;
  if (!key) return res.status(503).json({ ok: false });
  try {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + s + '?expand[]=line_items', {
      headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000)
    });
    if (r.status === 404) return res.status(404).json({ ok: false });
    if (!r.ok) { console.error('stripe', r.status); return res.status(502).json({ ok: false }); }
    const o = await r.json();
    if (o.payment_status !== 'paid' && o.payment_status !== 'no_payment_required') return res.status(200).json({ ok: true, paid: false });
    const bought = ((o.line_items && o.line_items.data) || []).map(i => String(i.description || '').trim().toLowerCase());
    const has = k => bought.some(d => d.startsWith(NAMES[k]));
    const out = { ok: true, paid: true, plan: has('complete') ? 'complete' : has('starter') ? 'starter' : null, extras: {} };
    for (const k of Object.keys(LINKS)) if (has(k)) out.extras[k] = LINKS[k];
    // ad codes saved by Utmify at checkout, reused so the next purchase keeps the same campaign
    if (/^[A-Za-z0-9_-]{1,200}$/.test(o.client_reference_id || '')) out.ref = o.client_reference_id;
    return res.status(200).json(out);
  } catch (e) {
    console.error('order', e.name);
    return res.status(502).json({ ok: false });
  }
};
