import fs from 'fs';
import path from 'path';

test('the app and server copies of the sync protocol are identical', () => {
  const app = fs.readFileSync(path.resolve(__dirname, 'protocol.ts'));
  const server = fs.readFileSync(path.resolve(__dirname, '../../server/src/sync/protocol.ts'));
  expect(app.equals(server)).toBe(true);
});
