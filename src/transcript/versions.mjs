import { clamp } from '../media/time.mjs';

export function chapterAt(recording, time) {
  if (!recording || !Number.isFinite(time)) return null;
  const chapters = recording.chapters ?? [];
  let current = null;
  for (const chapter of chapters) {
    if (chapter.time <= time) current = chapter;
    else break;
  }
  return current;
}

export function chapterBounds(recording, cueId) {
  const chapters = recording?.chapters ?? [];
  const index = chapters.findIndex((chapter) => chapter.cueId === cueId);
  if (index < 0) return null;
  const chapter = chapters[index];
  return {
    ...chapter,
    end: chapters[index + 1]?.time ?? recording.duration
  };
}

// Carry the playhead from one revision to another by matching the chapter that
// holds the current position and keeping the offset inside that chapter.
export function mapProgress(source, target, time) {
  if (!source || !target || !Number.isFinite(time)) {
    return { state: 'unavailable', reason: 'missing-recording', time: 0 };
  }
  const current = chapterAt(source, time);
  if (!current) return { state: 'unavailable', reason: 'no-chapter', time: 0 };
  const offset = Math.max(0, time - current.time);
  const match = chapterBounds(target, current.cueId);
  if (!match) return { state: 'unavailable', reason: 'missing-chapter', chapter: current, offset, time: 0 };
  const span = Math.max(0, match.end - match.time);
  if (offset > span) {
    return {
      state: 'clamped', reason: 'missing-content', chapter: current, target: match, offset,
      time: clamp(match.time, 0, target.duration)
    };
  }
  return {
    state: 'mapped', chapter: current, target: match, offset,
    time: clamp(match.time + offset, 0, target.duration)
  };
}
