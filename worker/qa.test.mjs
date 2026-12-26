import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runVideoQa } from './qa.mjs';

function makeFixture(args) {
  const res = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  assert.equal(res.status, 0, `ffmpeg failed: ${res.stderr}`);
}

test('QA passes a healthy vertical 1080x1920 video with balanced audio', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-qa-good-'));
  try {
    const mp4 = path.join(tmp, 'good.mp4');
    const sheet = path.join(tmp, 'sheet.jpg');
    const scriptPath = path.join(tmp, 'script.json');

    makeFixture([
      '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30:duration=6',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
      '-af', 'loudnorm=I=-14:TP=-1.5:LRA=7',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      mp4,
    ]);
    fs.writeFileSync(
      scriptPath,
      JSON.stringify({
        lines: [
          { text: 'Here is a crisp demo clip.', caps: '*Here is | a *crisp | *demo clip.' },
          { text: 'Every check runs automatically.', caps: '*Every check | *runs automatically.' },
        ],
      }),
    );

    const { report, contactSheetCreated } = await runVideoQa(mp4, {
      contactSheetPath: sheet,
      scriptPath,
    });

    assert.equal(contactSheetCreated, true, 'contact sheet JPG should be generated');
    assert.equal(fs.existsSync(sheet), true);
    assert.equal(report.width, 1080);
    assert.equal(report.height, 1920);
    assert.equal(report.blackEvents, 0);
    assert.equal(report.freezeEvents, 0);
    assert.ok(report.score >= 82, `expected high score, got ${report.score}`);
    assert.equal(report.verdict, 'pass');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('QA flags a defective black, silent, wrong-aspect video', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-qa-bad-'));
  try {
    const mp4 = path.join(tmp, 'bad.mp4');
    makeFixture([
      '-f', 'lavfi', '-i', 'color=c=black:size=640x480:rate=24:duration=6',
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=6',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      mp4,
    ]);

    const { report } = await runVideoQa(mp4);
    assert.equal(report.verdict, 'fail');
    assert.ok(report.score < 60, `expected low score, got ${report.score}`);
    assert.ok(report.blackEvents >= 1, 'should detect black frames');
    assert.ok(report.silenceSec >= 4, 'should detect extended silence');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
