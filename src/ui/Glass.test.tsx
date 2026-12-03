import { Platform, StyleSheet } from 'react-native';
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

test('Glass uses solid fallback on Android without the fallback prop', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  try {
    await render(
      <ThemeProvider>
        <Glass testID="g" />
      </ThemeProvider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('g').props.style).backgroundColor).toBe('rgba(22,22,26,.85)');
  } finally {
    platform.restore();
  }
});
