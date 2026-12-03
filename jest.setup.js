/* global jest */
// react-native-worklets is native-backed, so jest uses its JS mock. gesture-handler and reanimated both import it.
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
// gesture-handler's official jest setup stubs its native module.
require('react-native-gesture-handler/jestSetup');
