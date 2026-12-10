import { createServer } from 'node:http';
import { createApp } from './src/http/app.mjs';

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const server = createServer(createApp());

server.listen(port, host, () => {
  console.log(`CrossFlow AI local simulation: http://127.0.0.1:${port}`);
});
