# Liftwise

A local-first workout logger for Android, iOS and the web. Log sets with a camera-style dial, rest with a timer, and track progress. Everything is stored on the device in SQLite: no account, no server.

Built with Expo SDK 58, Expo Router, React Native, Drizzle ORM and Reanimated.

## Run it

Requires Node 22 or newer.

```bash
npm install
npx expo start --web     # in the browser
npx expo run:android     # on a device (needs JDK 17 via JAVA_HOME)
```

On the web the database lives in browser storage (OPFS), and only one tab can open it at a time.

## Develop

```bash
npx jest            # logic and data tests
npx tsc --noEmit    # typecheck
npx expo lint       # lint
```

- `AGENTS.md`: project map, layers and rules.
- `DESIGN.md`: the "Titanium" design system (colors, type, motion).
- `docs/superpowers/`: design specs and plans.

## License

[MIT](LICENSE)
