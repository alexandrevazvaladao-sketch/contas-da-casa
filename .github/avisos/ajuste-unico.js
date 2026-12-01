// Ajuste único: pedido Amazon de 01/12/2026 -> lançamentos de janeiro + lista do mercado. Roda uma vez e é apagado.
const { Firestore } = require('@google-cloud/firestore');
const db = new Firestore({ projectId: 'contas-da-casa-48988' });
const FONTE = 'Nubank Casal';
const ITENS = [
  ['Mostarda Hemmer', 19.90, 1, /mostarda/i], ['Salgadinho Kids Presunto', 3.97, 4, /salgadinho/i], ['Aveia Quaker Flocos Finos', 11.78, 2, /aveia/i],
  ['Saponáceo Cif', 11.99, 1, /sapon[aá]ceo|\bcif\b/i], ['Azeite de oliva O-Live', 32.99, 1, /azeite/i], ['Cappuccino 3 Corações', 29.59, 1, /cap+uccino/i], ['Farinha Láctea Nestlé', 34.39, 1, /farinha/i]
];
(async () => {
  const ref = db.doc('contasMeses/2027-01');
  await db.runTransaction(async tx => {
    const s = await tx.get(ref); const d = s.data() || {}; const L = d.lanc || [];
    if (L.some(x => x.id === 'amz20261201m')) { console.log('lançamentos já existem'); return; }
    const base = { tipo: 'despesa', fonte: FONTE, pessoa: 'Casal', data: '2026-12-01', venc: '', pago: false, fixa: false };
    L.push(Object.assign({}, base, { id: 'amz20261201m', desc: 'Amazon · mercado (promoção -R$ 12,82 já abatida)', valor: 155.48, cat: 'Supermercado', orig: 'mercado',
      itens: ITENS.map(i => ({ n: i[0], v: i[1], q: i[2] })) }));
    L.push(Object.assign({}, base, { id: 'amz20261201o', desc: 'Amazon · Origami papéis', valor: 12.84, cat: 'Gastos extras', orig: 'manual' }));
    tx.set(ref, Object.assign({}, d, { lanc: L, upd: Date.now() }));
    console.log('lançado em 2027-01');
  });
  const mref = db.doc('contas/mercado');
  await db.runTransaction(async tx => {
    const s = await tx.get(mref); const d = s.data() || {}; const lista = d.lista || [];
    let marc = 0, nov = 0;
    ITENS.forEach(i => {
      const ex = lista.find(x => !x.ok && i[3].test(x.n || ''));
      if (ex) { ex.ok = true; ex.em = Date.now(); marc++; }
      else if (!lista.some(x => i[3].test(x.n || ''))) { lista.push({ id: 'am' + Math.random().toString(36).slice(2, 9), n: i[0], ok: true, em: Date.now() }); nov++; }
    });
    tx.set(mref, Object.assign({}, d, { lista, upd: Date.now() }));
    console.log('lista: marcados ' + marc + ', novos ' + nov);
  });
  const t = (await ref.get()).data().lanc.filter(x => x.fonte === FONTE).length;
  console.log('ok, lançamentos de ' + FONTE + ' em jan: ' + t);
})().catch(e => { console.error(e.message); process.exit(1); });
