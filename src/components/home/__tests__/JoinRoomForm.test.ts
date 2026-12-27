import { describe, expect, it } from 'vitest';
import { extractRoomCode } from '@/components/home/JoinRoomForm';

describe('extractRoomCode', () => {
  it('normalizes plain codes and strips punctuation/whitespace', () => {
    expect(extractRoomCode('kmrtx')).toBe('KMRTX');
    expect(extractRoomCode(' k-m r t x ')).toBe('KMRTX');
    expect(extractRoomCode('kmrtx999')).toBe('KMRTX');
  });

  it('extracts the 5-character code from full invite URLs and paths', () => {
    expect(extractRoomCode('https://koma.example/room/kmrtx')).toBe('KMRTX');
    expect(extractRoomCode('https://koma.example/room/KMRTX/?style=velvet')).toBe('KMRTX');
    expect(extractRoomCode('/room/ab34z#top')).toBe('AB34Z');
  });
});
