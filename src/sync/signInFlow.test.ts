import {
  shouldOfferSignIn,
  parseAuthCallback,
  googleOutcome,
  callbackOutcome,
  serverErrorMessage,
  nonceMatches,
  GENERIC_ERROR,
  PASSWORD_ACCOUNT_ERROR,
} from './signInFlow';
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
  expect(parseAuthCallback('liftwise://auth-callback?token=abc.def&n=n1')).toEqual({ token: 'abc.def', n: 'n1' });
  expect(parseAuthCallback('http://localhost:8081/auth-callback?token=a%2Bb&n=x')).toEqual({ token: 'a+b', n: 'x' });
  expect(parseAuthCallback('liftwise://auth-callback?token=t')).toEqual({ token: 't', n: '' });
  expect(parseAuthCallback('liftwise://auth-callback?error=1&n=n1')).toEqual({ error: '1', n: 'n1' });
  expect(parseAuthCallback('liftwise://auth-callback?error=access_denied')).toEqual({ error: 'access_denied' });
  expect(parseAuthCallback('liftwise://auth-callback')).toEqual({ error: '1' });
  expect(parseAuthCallback('not a url')).toEqual({ error: '1' });
});

test('callback errors map to outcomes', () => {
  expect(callbackOutcome('access_denied')).toBe('cancelled');
  expect(callbackOutcome('account_not_linked')).toEqual({ error: PASSWORD_ACCOUNT_ERROR });
  expect(callbackOutcome('not_configured')).toBe('notConfigured');
  expect(callbackOutcome('state_mismatch')).toEqual({ error: GENERIC_ERROR });
  expect(callbackOutcome('1')).toEqual({ error: GENERIC_ERROR });
  expect(PASSWORD_ACCOUNT_ERROR).toBe('This email already has a password account. Sign in with email.');
  expect(GENERIC_ERROR).toBe("Couldn't finish Google sign-in.");
});

test('server messages for a linked password account', () => {
  expect(serverErrorMessage('Account not linked', undefined)).toBe(PASSWORD_ACCOUNT_ERROR);
  expect(serverErrorMessage('ACCOUNT NOT LINKED', undefined)).toBe(PASSWORD_ACCOUNT_ERROR);
  expect(serverErrorMessage('x', 'ACCOUNT_NOT_LINKED')).toBe(PASSWORD_ACCOUNT_ERROR);
  expect(serverErrorMessage('Request failed (500).', undefined)).toBe('Request failed (500).');
});

test('the pending nonce must match exactly', () => {
  expect(nonceMatches('abc', 'abc')).toBe(true);
  expect(nonceMatches('abc', 'abd')).toBe(false);
  expect(nonceMatches('abc', '')).toBe(false);
  expect(nonceMatches('abc', undefined)).toBe(false);
  expect(nonceMatches(null, 'abc')).toBe(false);
  expect(nonceMatches('', '')).toBe(false);
});

test('google error codes map to outcomes', () => {
  expect(googleOutcome('SIGN_IN_CANCELLED')).toBe('cancelled');
  expect(googleOutcome('IN_PROGRESS')).toBe('cancelled');
  expect(googleOutcome('ASYNC_OP_IN_PROGRESS')).toBe('cancelled');
  expect(googleOutcome('12501')).toBe('cancelled');
  expect(googleOutcome('cancel')).toBe('cancelled');
  expect(googleOutcome('dismiss')).toBe('cancelled');
  expect(googleOutcome(10)).toEqual({ error: "Google sign-in isn't set up for this build (SHA-1 not registered)." });
  expect(googleOutcome('DEVELOPER_ERROR')).toEqual({ error: "Google sign-in isn't set up for this build (SHA-1 not registered)." });
  expect(googleOutcome('PLAY_SERVICES_NOT_AVAILABLE')).toEqual({ error: 'Google Play Services is not available on this device.' });
  expect(googleOutcome('weird')).toEqual({ error: 'Google sign-in failed.' });
});
