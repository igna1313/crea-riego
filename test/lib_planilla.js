// Busca la planilla TESIS_EXCEL.xlsx local (no está en el repositorio: son datos reales del predio)
const fs = require('fs'), path = require('path');
function buscarPlanilla() {
  const c = [process.env.PLANILLA_XLSX, path.join(__dirname, 'datos/local/TESIS_EXCEL.xlsx')];
  try { const d = '/mnt/user-data/uploads'; fs.readdirSync(d).filter(f => /TESIS_EXCEL.*\.xlsx$/i.test(f)).forEach(f => c.push(path.join(d, f))); } catch (e) { }
  return c.filter(Boolean).find(f => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } }) || null;
}
module.exports = { buscarPlanilla };
