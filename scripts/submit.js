import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { zipSync } from 'fflate';

// Build from known source directories. Do not copy installed packages, private settings or database files.
const selected = ['README.md','SpendSense-v2-Guide.pdf','package.json','package-lock.json',
  '.env.example','.gitignore','server.js'];
for (const folder of ['src','public','scripts','database','tests']) {
  for (const file of readdirSync(folder, { withFileTypes:true })) {
    if (file.isFile() && !file.name.startsWith('.') && /\.(js|html|css|svg|md)$/.test(file.name)) {
      selected.push(folder + '/' + file.name);
    }
  }
}
const archive = {};
for (const file of selected) archive['SpendSense-v2/' + file] = new Uint8Array(readFileSync(file));
writeFileSync('SpendSense-v2.zip', zipSync(archive, { level: 8 }));
console.log('Created SpendSense-v2.zip with ' + selected.length + ' files. Private .env and node_modules are excluded.');
