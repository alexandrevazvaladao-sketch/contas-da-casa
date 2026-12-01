// Ajuste único: lança o estorno que faltava na fatura do Nubank Casal (dez/2026). Roda uma vez e é apagado.
const { Firestore } = require('@google-cloud/firestore');
const db = new Firestore({ projectId: 'contas-da-casa-48988' });
(async () => {
  const ref = db.doc('contasMeses/2026-12');
  await db.runTransaction(async tx => {
    const s = await tx.get(ref); const d = s.data() || {}; const L = d.lanc || [];
    if (L.some(x => /estorno 99food marquesa/i.test(x.desc || ''))) { console.log('já existe'); return; }
    const modelo = L.find(x => x.fonte === 'Nubank Casal' && x.orig === 'fatura' && /99food/i.test(x.desc || '')) || L.find(x => x.fonte === 'Nubank Casal' && x.orig === 'fatura');
    if (!modelo) throw new Error('sem modelo');
    const novo = Object.assign({}, modelo, { id: 'aj' + Date.now().toString(36), desc: 'Estorno 99food Marquesa', valor: -10.5, data: '2026-11-29', cat: 'Ifood/Delivery', pago: false });
    delete novo.venc;
    L.push(novo);
    tx.set(ref, Object.assign({}, d, { lanc: L, upd: Date.now() }));
    console.log('lançado, modelo com chaves: ' + Object.keys(modelo).join(','));
  });
  const d = (await ref.get()).data();
  const tot = d.lanc.filter(x => x.fonte === 'Nubank Casal' && x.orig === 'fatura').reduce((a, x) => a + (+x.valor || 0), 0);
  console.log('total fatura Nubank Casal (orig fatura): ' + tot.toFixed(2));
})().catch(e => { console.error(e.message); process.exit(1); });
