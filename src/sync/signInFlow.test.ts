import { shouldOfferSignIn, parseAuthCallback, googleOutcome } from './signInFlow';
import { createTestDb } from '../db/testDb';
import { getSignInOffered, setSignInOffered } from './state';
import { collectChanges } from './engine';

test('offer sign-in once, only when signed out', () => {
  expect(shouldOfferSignIn('signedOut', false)).toBe(true);
  expect(shouldOfferSignIn('signedOut', true)).toBe(false);
  expect(shouldOfferSignIn('signedIn', false)).toBe(false);
  expect(shouldOfferSignIn('loading', false)).toBe(false);
});

test('the offered flag persists and is not a synced setting', () => {
  const db = createTestDb();
  expect(getSignInOffered(db)).toBe(false);
  setSignInOffered(db);
  expect(getSignInOffered(db)).toBe(true);
  expect(collectChanges(db, 0).rows.some((r) => r.id === 'signInOffered')).toBe(false);
});

test('callback url parsing', () => {
  expect(parseAuthCallback('liftwise://auth-callback?token=abc.def')).toEqual({ token: 'abc.def' });
  expect(parseAuthCallback('http://localhost:8081/auth-callback?token=a%2Bb')).toEqual({ token: 'a+b' });
  expect(parseAuthCallback('liftwise://auth-callback?error=1')).toEqual({ error: true });
  expect(parseAuthCallback('liftwise://auth-callback')).toEqual({ error: true });
  expect(parseAuthCallback('not a url')).toEqual({ error: true });
});

test('google error codes map to outcomes', () => {
  expect(googleOutcome('SIGN_IN_CANCELLED')).toBe('cancelled');
  expect(googleOutcome('IN_PROGRESS')).toBe('cancelled');
  expect(googleOutcome('cancel')).toBe('cancelled');
  expect(googleOutcome('dismiss')).toBe('cancelled');
  expect(googleOutcome(10)).toEqual({ error: "Google sign-in isn't set up for this build (SHA-1 not registered)." });
  expect(googleOutcome('DEVELOPER_ERROR')).toEqual({ error: "Google sign-in isn't set up for this build (SHA-1 not registered)." });
  expect(googleOutcome('PLAY_SERVICES_NOT_AVAILABLE')).toEqual({ error: 'Google Play Services is not available on this device.' });
  expect(googleOutcome('weird')).toEqual({ error: 'Google sign-in failed.' });
});
