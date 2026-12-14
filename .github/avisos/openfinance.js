// Puxa faturas e compras do cartão pelo Open Finance (Meu Pluggy, grátis para uso pessoal) e grava no Firestore.
// O app só LÊ o resultado (contas/openfinance): não cria lançamento sozinho. Não imprime valores nem dados no log.
// Segredos (GitHub → Settings → Secrets): PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_ITEMS
// PLUGGY_ITEMS = "idDoItem:Nubank Casal;outroId:Nubank Isabella"  (cada banco conectado no Meu Pluggy vira um Item)
const { Firestore } = require('@google-cloud/firestore');
const db = new Firestore({ projectId: 'contas-da-casa-48988' });
const API = 'https://api.pluggy.ai';
const { PLUGGY_CLIENT_ID: cid, PLUGGY_CLIENT_SECRET: sec, PLUGGY_ITEMS: itemsEnv } = process.env;
const iso = d => d.toISOString().slice(0, 10);

async function api(path, key, body) {
  for (let t = 1; ; t++) {
    try { return await api1(path, key, body); }
    catch (e) { if (t >= 4 || !/HTTP (5\d\d|429)/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 3000 * t)); }
  }
}
async function api1(path, key, body) {
  const r = await fetch(API + path, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(path.split('?')[0] + ' → HTTP ' + r.status);
  return r.json();
}
async function paginado(path, key) {
  const out = []; let page = 1, total = 1;
  do { const j = await api(path + (path.includes('?') ? '&' : '?') + 'pageSize=500&page=' + page, key); out.push(...(j.results || [])); total = j.totalPages || 1; page++; } while (page <= total && page <= 10);
  return out;
}

// Compras: o Pluggy desligou o /transactions antigo (HTTP 410) para contas criadas a partir de jun/2026; o novo pagina por cursor.
async function cursor(path, key) {
  const out = []; let after = '';
  for (let i = 0; i < 20; i++) {
    const j = await api(path + (after ? '&after=' + encodeURIComponent(after) : ''), key);
    out.push(...(j.results || []));
    after = j.next ? new URL(j.next, API).searchParams.get('after') : '';
    if (!after) break;
  }
  return out;
}

(async () => {
  if (!cid || !sec || !itemsEnv) { console.log('Open Finance ainda não configurado (faltam os segredos do Pluggy).'); return; }
  const ref = db.doc('contas/openfinance');
  const atual = (await ref.get()).data() || {};
  if (process.env.FORCAR !== 'true' && atual.atualizado && Date.now() - Date.parse(atual.atualizado) < 5 * 3600e3) { console.log('Atualizado há pouco, nada a fazer.'); return; }

  const { apiKey } = await api('/auth', null, { clientId: cid, clientSecret: sec });
  const hoje = iso(new Date(Date.now() - 3 * 3600e3));
  const desde = iso(new Date(Date.now() - 50 * 864e5));
  const faturas = {}, compras = [], erros = [];
  const itens = itemsEnv.split(';').map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf(':'); return { id: s.slice(0, i).trim(), fonte: s.slice(i + 1).trim() }; });

  for (const it of itens) {
    try {
      const contas = (await api('/accounts?itemId=' + encodeURIComponent(it.id), apiKey)).results || [];
      console.log('Diag ' + it.fonte + ': ' + contas.length + ' contas [' + contas.map(c => c.type + '/' + c.subtype).join(', ') + ']');
      for (const c of contas.filter(c => c.type === 'CREDIT')) {
        const bs = await paginado('/bills?accountId=' + c.id, apiKey); console.log('Diag faturas: ' + bs.length);
        for (const b of bs) {
          if (!b.dueDate || !(b.totalAmount > 0)) continue;
          const venc = String(b.dueDate).slice(0, 10), fecha = b.billClosingDate ? String(b.billClosingDate).slice(0, 10) : '';
          faturas[venc.slice(0, 7) + '|' + it.fonte] = { v: Math.round(b.totalAmount * 100) / 100, venc, fecha, fechada: !!fecha && fecha <= hoje };
        }
        const ts = await cursor('/v2/transactions?accountId=' + c.id + '&dateFrom=' + desde, apiKey); console.log('Diag movimentos: ' + ts.length);
        for (const t of ts) {
          const d = String(t.date || '').slice(0, 10), v = Math.abs(+t.amount || 0);
          if (!d || !v || t.type === 'CREDIT') continue;                         // pagamentos da fatura e estornos não são compra
          const m = t.creditCardMetadata || {};
          compras.push({ id: t.id, data: d, desc: String(t.description || '').slice(0, 80), valor: Math.round(v * 100) / 100, fonte: it.fonte, cat: t.category || '', parc: m.totalInstallments > 1 ? (m.installmentNumber || 1) + '/' + m.totalInstallments : '' });
        }
      }
    } catch (e) { erros.push(it.fonte + ': ' + e.message); }
  }
  compras.sort((a, b) => (a.data < b.data ? 1 : -1));
  await ref.set({ atualizado: new Date().toISOString(), faturas, compras: compras.slice(0, 300), erros });
  console.log(`Open Finance: ${Object.keys(faturas).length} faturas · ${compras.length} compras · ${erros.length} erros`);
  erros.forEach(e => console.log('Erro: ' + e));
  if (erros.length && !Object.keys(faturas).length && !compras.length) process.exit(1);
})().catch(e => { console.error('Falhou:', e.message); process.exit(1); });
