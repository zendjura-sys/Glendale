// Реєстрація глобальних команд «/» (PUT замінює весь список). Запуск: npm run register
import { definitions } from './commands.js';
import { api } from './gamecon.js';

const saved = await api('PUT', `/applications/${process.env.GAMECON_APP_ID}/commands`, definitions);
console.log(`Зареєстровано команд: ${saved.length}`);
