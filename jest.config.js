module.exports = {
  preset: 'jest-expo',
  // reanimated's official jest resolver: it swaps in the JS-only builds of reanimated.
  resolver: 'react-native-reanimated/jest/resolver.js',
  setupFiles: ['<rootDir>/jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/.superpowers/', '/server/'],
};
