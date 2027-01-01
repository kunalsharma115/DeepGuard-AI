import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { FrameTimeline } from '../components/FrameTimeline';
import { ScoreThresholdBar } from '../components/ScoreThresholdBar';

describe('DeepGuard Web Components', () => {
  it('renders landing page hero, pipeline overview, and key actions', () => {
    render(<App />);
    expect(
      screen.getByText(/Screen images and videos for synthetic facial manipulation/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start Analyzing Media/i })).toBeInTheDocument();
    expect(screen.getByText(/Magic-Byte Validation/i)).toBeInTheDocument();
  });

  it('shows uncalibrated score notice, gauge, and threshold marker', () => {
    render(<ScoreThresholdBar score={0.72} threshold={0.5} isCalibrated={false} />);
    expect(screen.getByText(/Uncalibrated Model Score/i)).toBeInTheDocument();
    expect(screen.getByText('0.7200')).toBeInTheDocument();
    expect(screen.getByText('T=0.50')).toBeInTheDocument();
  });

  it('renders frame timeline chart and selection summary', () => {
    render(
      <FrameTimeline
        threshold={0.5}
        frames={[
          { frameIndex: 0, timestampSec: 0, faceDetected: true, fakeScore: 0.25 },
          { frameIndex: 10, timestampSec: 1.5, faceDetected: false, fakeScore: 0.78 },
        ]}
      />
    );
    expect(screen.getByText(/Frame-by-Frame Score Summary/i)).toBeInTheDocument();
    expect(screen.getByText(/Selected: Frame #0 at 0s/i)).toBeInTheDocument();
  });

  it('surfaces honest warning when baseline untrained head is active', () => {
    render(<DisclaimerBanner trainedOnDeepfakes={false} isCalibrated={false} />);
    expect(
      screen.getByText(/Baseline Untrained Deepfake Head Active/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/must not be read as a guaranteed percentage probability/i)
    ).toBeInTheDocument();
  });
});
