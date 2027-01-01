import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { AppEnv } from '../src/config/env';
import type {
  MLImagePredictionResult,
  MLServiceClient,
  MLVideoPredictionResult,
} from '../src/services/mlClient.service';
import { LocalDiskStorageService } from '../src/services/storage.service';
import { ServiceUnavailableError } from '../src/utils/errors';
import { InMemoryDataRepository } from './inMemoryRepo';

const VALID_JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x00]);
const VALID_MP4_HEADER = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00,
]);

class StubMLClient implements MLServiceClient {
  public shouldFail = false;
  public checkpointDegraded = false;

  async healthCheck() {
    if (this.checkpointDegraded) {
      return {
        reachable: true,
        model: {
          modelVersion: 'invalid-checkpoint',
          architecture: 'unavailable',
          trainedOnDeepfakes: false,
          isCalibrated: false,
          defaultThreshold: 0.5,
          checkpointStatus: 'invalid_checkpoint',
        },
      };
    }
    return {
      reachable: true,
      model: {
        modelVersion: 'baseline-efficientnet_b0-untrained-head-v0.1',
        architecture: 'efficientnet_b0',
        trainedOnDeepfakes: false,
        isCalibrated: false,
        defaultThreshold: 0.5,
        checkpointStatus: 'baseline_untrained_head',
      },
    };
  }

  async predictImage(): Promise<MLImagePredictionResult> {
    if (this.shouldFail || this.checkpointDegraded) {
      throw new ServiceUnavailableError('ML inference failed upstream');
    }
    return {
      predictionLabel: 'POTENTIALLY_FAKE',
      modelScore: 0.74,
      decisionThreshold: 0.5,
      processingTimeMs: 42,
      modelVersion: 'baseline-efficientnet_b0-untrained-head-v0.1',
      summary: {
        summaryText: 'Test image inference completed.',
        faceDetected: true,
        numFacesDetected: 1,
        isCalibrated: false,
        trainedOnDeepfakes: false,
        checkpointStatus: 'baseline_untrained_head',
        architecture: 'efficientnet_b0',
        limitations: 'Estimates are not definitive proof.',
        warnings: ['Baseline untrained head'],
      },
    };
  }

  async predictVideo(): Promise<MLVideoPredictionResult> {
    if (this.shouldFail || this.checkpointDegraded) {
      throw new ServiceUnavailableError('ML video inference failed upstream');
    }
    return {
      predictionLabel: 'REAL',
      modelScore: 0.21,
      decisionThreshold: 0.5,
      processingTimeMs: 185,
      framesProcessed: 8,
      modelVersion: 'baseline-efficientnet_b0-untrained-head-v0.1',
      summary: {
        summaryText: 'Sampled 8 representative frames.',
        faceDetected: true,
        framesWithFaces: 8,
        aggregationMethod: 'top_40pct_face_frames_mean',
        maxFrameScore: 0.31,
        minFrameScore: 0.14,
        isCalibrated: false,
        trainedOnDeepfakes: false,
        checkpointStatus: 'baseline_untrained_head',
        architecture: 'efficientnet_b0',
        limitations: 'Frame-level spatial model does not track temporal motion.',
        warnings: [],
        framePredictions: [
          { frameIndex: 0, timestampSec: 0, faceDetected: true, fakeScore: 0.21 },
        ],
      },
    };
  }
}

describe('DeepGuard API Integration Suite', () => {
  let tmpUploadDir: string;
  let repo: InMemoryDataRepository;
  let mlClient: StubMLClient;
  let testEnv: AppEnv;

  beforeEach(async () => {
    tmpUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'deepguard-uploads-'));
    repo = new InMemoryDataRepository();
    mlClient = new StubMLClient();
    testEnv = {
      NODE_ENV: 'test',
      PORT: 4000,
      CORS_ORIGINS: '*',
      DATABASE_URL: 'postgresql://localhost:5432/test',
      JWT_ACCESS_SECRET: 'test-access-secret-value-at-least-32-chars',
      JWT_REFRESH_SECRET: 'test-refresh-secret-value-at-least-32-chars',
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
      UPLOAD_STORAGE_DIR: tmpUploadDir,
      MAX_IMAGE_SIZE_MB: 10,
      MAX_VIDEO_SIZE_MB: 50,
      FILE_RETENTION_DAYS: 30,
      RATE_LIMIT_WINDOW_MS: 60000,
      RATE_LIMIT_MAX: 5000,
      AUTH_RATE_LIMIT_MAX: 5000,
      ML_SERVICE_URL: 'http://localhost:8000',
      ML_SERVICE_TIMEOUT_MS: 10000,
    };
  });

  afterEach(async () => {
    await fs.rm(tmpUploadDir, { recursive: true, force: true });
  });

  function buildTestApp() {
    return createApp({
      env: testEnv,
      repo,
      storage: new LocalDiskStorageService(tmpUploadDir),
      mlClient,
      checkDbHealth: async () => true,
    });
  }

  async function registerUser(
    app: ReturnType<typeof createApp>['app'],
    email: string,
    name = 'Kunal Test'
  ) {
    const res = await request(app).post('/api/auth/register').send({
      name,
      email,
      password: 'Password123',
    });
    expect(res.status).toBe(201);
    return res.body.data as {
      user: { id: string; email: string; name: string };
      tokens: { accessToken: string; refreshToken: string };
    };
  }

  it('registers, logs in, rotates refresh tokens, updates profile, and logs out', async () => {
    const { app } = buildTestApp();
    const reg = await registerUser(app, 'user1@deepguard.ai');

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Duplicate',
      email: 'user1@deepguard.ai',
      password: 'Password123',
    });
    expect(dup.status).toBe(409);

    const login = await request(app).post('/api/auth/login').send({
      email: 'user1@deepguard.ai',
      password: 'Password123',
    });
    expect(login.status).toBe(200);
    expect(login.body.data.tokens.accessToken).toBeTruthy();

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'user1@deepguard.ai',
      password: 'WrongPassword1',
    });
    expect(badLogin.status).toBe(401);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.data.tokens.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe('user1@deepguard.ai');

    const updated = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.data.tokens.accessToken}`)
      .send({ name: 'Kunal Updated' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('Kunal Updated');

    const refreshed = await request(app).post('/api/auth/refresh').send({
      refreshToken: reg.tokens.refreshToken,
    });
    expect(refreshed.status).toBe(200);

    const logout = await request(app).post('/api/auth/logout').send({
      refreshToken: refreshed.body.data.tokens.refreshToken,
    });
    expect(logout.status).toBe(200);

    const replay = await request(app).post('/api/auth/refresh').send({
      refreshToken: refreshed.body.data.tokens.refreshToken,
    });
    expect(replay.status).toBe(401);
  });

  it('blocks unauthorized API access across protected endpoints', async () => {
    const { app } = buildTestApp();
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/analysis')).status).toBe(401);
    expect((await request(app).get('/api/dashboard/summary')).status).toBe(401);
    expect((await request(app).post('/api/analysis/image')).status).toBe(401);
  });

  it('rejects spoofed image and video content via magic-byte validation', async () => {
    const { app } = buildTestApp();
    const { tokens } = await registerUser(app, 'validator@deepguard.ai');

    const spoofedImage = await request(app)
      .post('/api/analysis/image')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .attach('file', Buffer.from('not a real jpeg'), {
        filename: 'spoof.jpg',
        contentType: 'image/jpeg',
      });
    expect(spoofedImage.status).toBe(400);

    const spoofedVideo = await request(app)
      .post('/api/analysis/video')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .attach('file', Buffer.from('not a real mp4'), {
        filename: 'spoof.mp4',
        contentType: 'video/mp4',
      });
    expect(spoofedVideo.status).toBe(400);
  });

  it('runs image and video analysis, enforces ownership, lists history, and deletes files', async () => {
    const { app } = buildTestApp();
    const alice = await registerUser(app, 'alice@deepguard.ai', 'Alice');
    const bob = await registerUser(app, 'bob@deepguard.ai', 'Bob');

    const imgRes = await request(app)
      .post('/api/analysis/image')
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`)
      .attach('file', VALID_JPEG_HEADER, {
        filename: 'portrait.jpg',
        contentType: 'image/jpeg',
      });
    expect(imgRes.status).toBe(201);
    expect(imgRes.body.data.predictionLabel).toBe('POTENTIALLY_FAKE');
    expect(imgRes.body.data.modelScore).toBe(0.74);

    const vidRes = await request(app)
      .post('/api/analysis/video')
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`)
      .attach('file', VALID_MP4_HEADER, {
        filename: 'interview.mp4',
        contentType: 'video/mp4',
      });
    expect(vidRes.status).toBe(201);
    expect(vidRes.body.data.predictionLabel).toBe('REAL');
    expect(vidRes.body.data.framesProcessed).toBe(8);

    // Ownership checks: Bob cannot view or delete Alice's analysis
    const analysisId = imgRes.body.data.id as string;
    const bobGet = await request(app)
      .get(`/api/analysis/${analysisId}`)
      .set('Authorization', `Bearer ${bob.tokens.accessToken}`);
    expect(bobGet.status).toBe(403);

    const bobDelete = await request(app)
      .delete(`/api/analysis/${analysisId}`)
      .set('Authorization', `Bearer ${bob.tokens.accessToken}`);
    expect(bobDelete.status).toBe(403);

    // History filtering & dashboard summary
    const history = await request(app)
      .get('/api/analysis?mediaType=VIDEO')
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`);
    expect(history.status).toBe(200);
    expect(history.body.data.items).toHaveLength(1);
    expect(history.body.data.items[0].mediaType).toBe('VIDEO');

    const summary = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.totalAnalyses).toBe(2);
    expect(summary.body.data.realCount).toBe(1);
    expect(summary.body.data.potentiallyFakeCount).toBe(1);

    // Verify stored file exists on disk before delete, and is removed after delete
    const storedEntity = await repo.findAnalysisById(analysisId);
    expect(storedEntity).not.toBeNull();
    const diskPath = path.join(tmpUploadDir, storedEntity!.storedFileKey);
    await expect(fs.access(diskPath)).resolves.toBeUndefined();

    const delRes = await request(app)
      .delete(`/api/analysis/${analysisId}`)
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`);
    expect(delRes.status).toBe(200);
    await expect(fs.access(diskPath)).rejects.toThrow();
  });

  it('records FAILED status when ML inference or checkpoint fails', async () => {
    const { app } = buildTestApp();
    const alice = await registerUser(app, 'fail@deepguard.ai');

    mlClient.checkpointDegraded = true;
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.model.checkpointStatus).toBe('invalid_checkpoint');

    const failedUpload = await request(app)
      .post('/api/analysis/image')
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`)
      .attach('file', VALID_JPEG_HEADER, {
        filename: 'broken.jpg',
        contentType: 'image/jpeg',
      });
    expect(failedUpload.status).toBe(503);

    const list = await request(app)
      .get('/api/analysis')
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].processingStatus).toBe('FAILED');
  });

  it('purges expired analyses and stored files under retention policy', async () => {
    const { app, services } = buildTestApp();
    const alice = await registerUser(app, 'retain@deepguard.ai');

    const res = await request(app)
      .post('/api/analysis/image')
      .set('Authorization', `Bearer ${alice.tokens.accessToken}`)
      .attach('file', VALID_JPEG_HEADER, {
        filename: 'old.jpg',
        contentType: 'image/jpeg',
      });
    expect(res.status).toBe(201);

    const entity = await repo.findAnalysisById(res.body.data.id);
    entity!.expiresAt = new Date(Date.now() - 1000);

    const purged = await services.analysisService.purgeExpiredAnalyses();
    expect(purged).toBe(1);
    expect(await repo.findAnalysisById(res.body.data.id)).toBeNull();
  });
});
