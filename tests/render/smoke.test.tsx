import { screen } from '@testing-library/react-native';
import { AppText } from '@/presentation/ui/AppText';
import { renderWith } from './harness';

describe('the render tests work at all', () => {
  it('draws text inside the theme and settings', () => {
    renderWith(<AppText>Hello BirrPulse</AppText>);
    expect(screen.getByText('Hello BirrPulse')).toBeTruthy();
  });
});
