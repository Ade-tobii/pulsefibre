import { migrator } from './migrator.js';
import { seed } from './seed.js';
import { sequelize } from './sequelize.js';

const command = process.argv[2];

try {
  if (command === 'migrate') await migrator.up();
  else if (command === 'undo') await migrator.down();
  else if (command === 'seed') await seed();
  else throw new Error(`Unknown command "${command}". Use: migrate | undo | seed`);
  console.log(`db:${command} done`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
