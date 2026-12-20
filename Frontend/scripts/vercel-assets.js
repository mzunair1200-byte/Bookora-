// Vercel drops any folder called node_modules, and Expo puts icon fonts and images in
// dist/assets/node_modules. Rename it and update the references after `expo export`.
const fs = require('fs');
const path = require('path');

const dist = path.join(__dirname, '..', 'dist');
const from = path.join(dist, 'assets', 'node_modules');
if (fs.existsSync(from)) fs.renameSync(from, path.join(dist, 'assets', 'vendor'));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
  const file = path.join(dir, entry.name);
  if (entry.isDirectory()) walk(file);
  else if (/\.(js|css|html|json)$/.test(entry.name)) {
    const text = fs.readFileSync(file, 'utf8');
    if (text.includes('assets/node_modules/')) fs.writeFileSync(file, text.split('assets/node_modules/').join('assets/vendor/'));
  }
});
walk(dist);
