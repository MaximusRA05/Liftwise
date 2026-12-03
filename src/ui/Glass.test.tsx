import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../theme/ThemeProvider';
import { Glass } from './Glass';

test('Glass uses solid fallback when asked', async () => {
  await render(
    <ThemeProvider>
      <Glass fallback testID="g" />
    </ThemeProvider>,
  );
  expect(StyleSheet.flatten(screen.getByTestId('g').props.style).backgroundColor).toBe('rgba(22,22,26,.85)');
});
