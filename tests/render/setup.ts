// Things that exist only on a phone are replaced here, so screens can be drawn in a test.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

// Animations (the bucket bars filling) tick on timers: keep time still so a test never has half-finished animations
// changing the screen under it, and React does not warn about updates that happen between steps.
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});
