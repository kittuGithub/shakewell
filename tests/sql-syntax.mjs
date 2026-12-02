import { readFile, readdir } from 'node:fs/promises';
import { parse } from 'pgsql-parser';

for (const directory of ['supabase/migrations', 'supabase/tests']) {
  for (const filename of await readdir(directory)) {
    if (!filename.endsWith('.sql')) continue;
    const source = await readFile(`${directory}/${filename}`, 'utf8');
    const result = await parse(source);
    if (!result.stmts?.length) throw new Error(`No statements parsed in ${filename}`);
    console.log(`Parsed ${filename}: ${result.stmts.length} PostgreSQL statements`);
  }
}
