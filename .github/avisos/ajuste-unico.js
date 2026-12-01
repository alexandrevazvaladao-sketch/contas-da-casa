// Ajuste único: põe Spotify e iFood Club (e confere as outras cobranças fixas) na previsão de jan/2027 em diante. Roda uma vez e é apagado.
const { Firestore } = require('@google-cloud/firestore');
const db = new Firestore({ projectId: 'contas-da-casa-48988' });
const FIXAS = [
  { re: /spotify/i, desc: 'Spotify', valor: 31.9, cat: 'Assinaturas', fonte: 'Nubank Casal' },
  { re: /ifood club/i, desc: 'iFood Club', valor: 5.95, cat: 'Ifood/Delivery', fonte: 'Nubank Casal' },
  { re: /celular|intercel/i, desc: 'Celular', valor: 55, cat: 'Celular', fonte: 'Inter Alexandre' },
  { cat: 'Contador', desc: 'Contador', valor: 137, fonte: 'Nubank Casal' },
  { cat: 'IA', desc: 'IA', valor: 120, fonte: 'Nubank Casal' },
  { cat: 'Internet', desc: 'Internet', valor: 99.9, fonte: 'Nubank Casal' },
  { cat: 'Seguro', desc: 'Seguro', valor: 97.06, fonte: 'Nubank Casal' },
];
(async () => {
  const snap = await db.collection('contasMeses').get();
  const meses = snap.docs.map(d => d.id).filter(id => id >= '2027-01').sort();
  console.log('meses a partir de 2027-01: ' + meses.length + ' (' + (meses[0] || '-') + ' até ' + (meses[meses.length - 1] || '-') + ')');
  let tot = 0;
  for (const id of meses) {
    const ref = db.doc('contasMeses/' + id);
    await db.runTransaction(async tx => {
      const s = await tx.get(ref); const d = s.data() || {}; const L = d.lanc || [];
      const add = [];
      for (const f of FIXAS) {
        const existe = L.some(x => x.tipo === 'despesa' && !x.proj && (f.re ? f.re.test(x.desc || '') : (x.cat === f.cat)));
        if (existe) continue;
        add.push({ id: 'aj' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), desc: f.desc, valor: f.valor, tipo: 'despesa', cat: f.cat, fonte: f.fonte, pessoa: 'Casal', orig: 'planilha', prev: true, pago: false });
      }
      if (add.length) { tx.set(ref, Object.assign({}, d, { lanc: L.concat(add), upd: Date.now() })); tot += add.length; console.log(id + ': +' + add.map(a => a.desc).join(', ')); }
    });
  }
  console.log('lançamentos adicionados: ' + tot);
})().catch(e => { console.error(e.message); process.exit(1); });
