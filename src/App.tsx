import { FolderSync, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ContinuousVadRecorder,
  type VadState,
} from './audio/continuousListener';
import { type LiveAudioMetrics, PcmRecorder } from './audio/recorder';
import { processRecordedAudio } from './audio/silenceTrimmer';
import {
  computeWaveformEnvelope,
  computeWaveformPeaks,
  decodeWav16,
  encodeWav16,
  resampleMono,
} from './audio/wavEncoder';
import { Header } from './components/Header';
import { ImportModal } from './components/ImportModal';
import { RecordingStage } from './components/RecordingStage';
import { ScriptListSidebar } from './components/ScriptListSidebar';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { DEFAULT_SCRIPT_VERSION, PRESET_PACKS } from './data/presets';
import {
  ContinuousSpeechListener,
  isSpeechRecognitionSupported,
  LiveSpeechRecognizer,
} from './speech/speechRecognizer';
import { evaluateReadingAccuracy } from './speech/textMatcher';
import { exportProjectZip } from './storage/exporter';
import {
  clearAllAudioFromDb,
  deleteAudioBlobsFromDb,
  loadDirectoryHandleFromDb,
  loadProjectFromDb,
  loadRawWavFromDb,
  loadTrimmedWavFromDb,
  saveAudioBlobsToDb,
  saveDirectoryHandleToDb,
  saveProjectToDb,
} from './storage/indexedDb';
import {
  deleteWavFromLocalFolder,
  ensureFolderPermission,
  isLocalFolderSupported,
  loadProjectFromLocalFolder,
  pickLocalFolder,
  saveProjectMetadataToLocalFolder,
  saveWavToLocalFolder,
} from './storage/localFolder';
import {
  type CorpusItem,
  type CorpusProject,
  type CorpusSettings,
  DEFAULT_SETTINGS,
  type RecordingMetadata,
} from './types/corpus';

function createDefaultProject(): CorpusProject {
  const starter = PRESET_PACKS[0];
  const now = new Date().toISOString();
  return {
    id: `proj_${Date.now()}`,
    name: 'AIエージェント指示コーパス',
    speaker: 'speaker_01',
    createdAt: now,
    updatedAt: now,
    items: starter.items.map((it) => ({ ...it, status: 'pending' })),
    settings: { ...DEFAULT_SETTINGS },
    scriptVersion: DEFAULT_SCRIPT_VERSION,
    presetIds: [starter.id],
  };
}

/** Speech check missed, but close enough that it may just be a recognition error. */
const PARTIAL_MATCH_MIN_SIMILARITY = 50;
/** Pause allowed inside a take before it is closed (script not yet matched). */
const HANDS_FREE_END_SILENCE_MS = 1300;
/** Pause that closes the take once recognition matches the script. */
const MATCHED_END_SILENCE_MS = 550;
function isPartialMatch(
  qualityOk: boolean,
  recognition: { verdict: string; similarity: number } | undefined,
): boolean {
  return (
    qualityOk &&
    !!recognition &&
    recognition.verdict !== 'pass' &&
    recognition.verdict !== 'unavailable' &&
    recognition.similarity >= PARTIAL_MATCH_MIN_SIMILARITY
  );
}

function formatTimeHHMMSS(date = new Date()): string {
  return date.toTimeString().slice(0, 8);
}

export default function App() {
  const [project, setProject] = useState<CorpusProject>(createDefaultProject);
  const [hydrated, setHydrated] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Recording & Playback State
  const [isRecording, setIsRecording] = useState(false);
  const [handsFreeActive, setHandsFreeActive] = useState(false);
  const [handsFreeVadState, setHandsFreeVadState] = useState<VadState>('listening');
  const [handsFreeFeedback, setHandsFreeFeedback] = useState<{
    type: 'ok' | 'retry';
    text: string;
  } | null>(null);
  const [speechErrorCode, setSpeechErrorCode] = useState<string | null>(null);
  const [takeCount, setTakeCount] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [liveMetrics, setLiveMetrics] = useState<LiveAudioMetrics | null>(null);
  const [recordingElapsedMs, setRecordingElapsedMs] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [playbackProgress, setPlaybackProgress] = useState(0);

  // Local Folder Sync State
  const [folderHandle, setFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [pendingReconnectHandle, setPendingReconnectHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(
    null,
  );

  // Modals
  const [showSettings, setShowSettings] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Refs for audio engine & timers
  const recorderRef = useRef<PcmRecorder>(new PcmRecorder());
  const recognizerRef = useRef<LiveSpeechRecognizer>(new LiveSpeechRecognizer());
  const continuousVadRef = useRef<ContinuousVadRecorder>(new ContinuousVadRecorder());
  const continuousSpeechRef = useRef<ContinuousSpeechListener>(
    new ContinuousSpeechListener(),
  );
  const projectRef = useRef<CorpusProject>(project);
  const safeIndexRef = useRef<number>(0);
  const folderHandleRef = useRef<FileSystemDirectoryHandle | null>(folderHandle);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const recordStartTimeRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const playRafRef = useRef<number | null>(null);
  const holdKeyCodeRef = useRef<string | null>(null);
  const vadPausedForPlaybackRef = useRef<boolean>(false);
  // Hands-free: after a usable take, stop listening until the user decides (Enter / R).
  const awaitingDecisionRef = useRef<boolean>(false);
  const stopHandsFreeRef = useRef<() => void>(() => {});
  const playAfterSegmentRef = useRef<string | null>(null);
  const playItemAudioRef = useRef<(itemId: string) => Promise<void>>(async () => {});
  const handsFreeActiveRef = useRef<boolean>(false);

  const speechSupported = isSpeechRecognitionSupported();
  const folderSupported = isLocalFolderSupported();

  const showToast = useCallback(
    (text: string, type: 'info' | 'error' | 'success' = 'info') => {
      setToast({ text, type });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initial Hydration from IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      let saved = await loadProjectFromDb();
      if (saved && saved.scriptVersion !== DEFAULT_SCRIPT_VERSION) {
        // One-time reset: discard old takes and switch to the new default script.
        await clearAllAudioFromDb();
        saved = {
          ...createDefaultProject(),
          settings: { ...DEFAULT_SETTINGS, ...saved.settings },
        };
      }
      if (active && saved && saved.items.length > 0) {
        setProject({
          ...saved,
          settings: { ...DEFAULT_SETTINGS, ...saved.settings },
        });
        const firstPending = saved.items.findIndex((i) => i.status === 'pending');
        setCurrentIndex(firstPending >= 0 ? firstPending : 0);
      }

      if (folderSupported) {
        const storedHandle = await loadDirectoryHandleFromDb();
        if (active && storedHandle) {
          const hasPerm = await ensureFolderPermission(storedHandle, false);
          if (hasPerm) {
            setFolderHandle(storedHandle);
          } else {
            setPendingReconnectHandle(storedHandle);
          }
        }
      }
      if (active) setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, [folderSupported]);

  // Persist project changes to IndexedDB + Local Folder metadata
  useEffect(() => {
    if (!hydrated) return;
    saveProjectToDb(project).catch(() => {});
    if (folderHandle) {
      saveProjectMetadataToLocalFolder(folderHandle, project)
        .then(() => setLastSavedLabel(formatTimeHHMMSS()))
        .catch(() => {});
    }
  }, [project, hydrated, folderHandle]);

  const safeIndex = Math.min(currentIndex, Math.max(0, project.items.length - 1));
  const currentItem = project.items[safeIndex];

  projectRef.current = project;
  safeIndexRef.current = safeIndex;
  handsFreeActiveRef.current = handsFreeActive;
  folderHandleRef.current = folderHandle;

  // Cleanup continuous listener on unmount
  useEffect(() => {
    const vad = continuousVadRef.current;
    const speech = continuousSpeechRef.current;
    return () => {
      vad.stop();
      speech.stop();
    };
  }, []);

  // Stop audio playback helper
  const stopPlayback = useCallback(() => {
    if (playRafRef.current !== null) {
      cancelAnimationFrame(playRafRef.current);
      playRafRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsPlaying(false);
    setPlaybackProgress(0);
    if (vadPausedForPlaybackRef.current) {
      vadPausedForPlaybackRef.current = false;
      // Drop anything the recognizer heard from the speaker, then resume listening.
      continuousSpeechRef.current.clearBuffer();
      if (!awaitingDecisionRef.current) continuousVadRef.current.setPaused(false);
    }
  }, []);

  // Stop playback & reset per-item take counter when switching items
  useEffect(() => {
    stopPlayback();
    setTakeCount(0);
    setSpeechErrorCode(null);
    setLiveTranscript('');
    if (awaitingDecisionRef.current) {
      // Moved to another script: start listening for it.
      awaitingDecisionRef.current = false;
      continuousSpeechRef.current.clearBuffer();
      continuousVadRef.current.setPaused(false);
      setHandsFreeFeedback(null);
    }
  }, [safeIndex, stopPlayback]);

  const playItemAudio = useCallback(
    async (itemId: string) => {
      stopPlayback();
      const blob = await loadTrimmedWavFromDb(itemId);
      if (!blob) {
        showToast('音声データが見つかりません', 'error');
        return;
      }

      if (handsFreeActiveRef.current) {
        // Don't let the playback be captured as a new take.
        vadPausedForPlaybackRef.current = true;
        continuousVadRef.current.setPaused(true);
      }
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioElRef.current = audio;

      audio.onended = () => {
        stopPlayback();
      };

      const trackProgress = () => {
        if (!audioElRef.current) return;
        const dur = audioElRef.current.duration;
        if (dur && Number.isFinite(dur) && dur > 0) {
          setPlaybackProgress(Math.min(1, audioElRef.current.currentTime / dur));
        }
        playRafRef.current = requestAnimationFrame(trackProgress);
      };

      setIsPlaying(true);
      try {
        await audio.play();
        playRafRef.current = requestAnimationFrame(trackProgress);
      } catch {
        stopPlayback();
      }
    },
    [stopPlayback, showToast],
  );

  playItemAudioRef.current = playItemAudio;

  const handleTogglePlay = useCallback(() => {
    if (!currentItem?.recording) return;
    if (isPlaying) {
      stopPlayback();
    } else {
      playItemAudio(currentItem.id);
    }
  }, [currentItem, isPlaying, stopPlayback, playItemAudio]);

  // Local folder connect / resume
  const activateFolderHandle = useCallback(
    async (handle: FileSystemDirectoryHandle) => {
      const granted = await ensureFolderPermission(handle, true);
      if (!granted) {
        showToast('フォルダへの書き込み権限が許可されませんでした', 'error');
        return;
      }

      setFolderHandle(handle);
      setPendingReconnectHandle(null);
      await saveDirectoryHandleToDb(handle);

      const loaded = await loadProjectFromLocalFolder(handle);
      if (loaded && loaded.project.items.length > 0) {
        // Restore WAV files from disk into IndexedDB so playback works immediately
        for (const [itemId, wavBlob] of loaded.wavFiles.entries()) {
          await saveAudioBlobsToDb(itemId, wavBlob, wavBlob);
        }
        const restoredProject: CorpusProject = {
          ...loaded.project,
          settings: { ...DEFAULT_SETTINGS, ...loaded.project.settings },
        };
        setProject(restoredProject);
        const nextPending = restoredProject.items.findIndex(
          (i) => i.status === 'pending',
        );
        setCurrentIndex(nextPending >= 0 ? nextPending : 0);
        setLastSavedLabel(formatTimeHHMMSS());
        showToast(
          `フォルダ「${handle.name}」から前回の収録（WAV ${loaded.wavFiles.size}件）を復元しました`,
          'success',
        );
      } else {
        // Brand new folder: sync current project & existing WAVs immediately
        await saveProjectMetadataToLocalFolder(handle, project);
        let syncedCount = 0;
        for (const item of project.items) {
          if (item.recording) {
            const blob = await loadTrimmedWavFromDb(item.id);
            if (blob) {
              await saveWavToLocalFolder(handle, item.id, blob);
              syncedCount++;
            }
          }
        }
        setLastSavedLabel(formatTimeHHMMSS());
        showToast(
          `フォルダ「${handle.name}」と連携しました${syncedCount > 0 ? `（既存WAV ${syncedCount}件を書き出し）` : ''}`,
          'success',
        );
      }
    },
    [project, showToast],
  );

  const handleConnectFolder = useCallback(async () => {
    try {
      const handle = await pickLocalFolder();
      if (!handle) return;
      await activateFolderHandle(handle);
    } catch (err) {
      showToast(`フォルダ選択エラー: ${(err as Error).message}`, 'error');
    }
  }, [activateFolderHandle, showToast]);

  // Start Recording
  const startRecording = useCallback(async () => {
    if (isRecording || !currentItem) return;
    stopPlayback();
    setLiveTranscript('');
    setRecordingElapsedMs(0);

    try {
      await recorderRef.current.start(
        {
          deviceId: project.settings.deviceId || undefined,
          inputGainDb: project.settings.inputGainDb,
          autoGainControl: project.settings.autoGainControl,
        },
        (metrics) => {
          setLiveMetrics(metrics);
        },
      );
    } catch (err) {
      showToast(
        `マイクの起動に失敗しました（権限を確認してください）: ${(err as Error).message}`,
        'error',
      );
      return;
    }

    if (project.settings.enableSpeechCheck && speechSupported) {
      setSpeechErrorCode(null);
      recognizerRef.current.start(
        project.settings.recognitionLang,
        (text) => {
          setLiveTranscript(text);
        },
        (errCode) => {
          setSpeechErrorCode(errCode);
        },
      );
    }

    recordStartTimeRef.current = performance.now();
    setIsRecording(true);
    timerRef.current = window.setInterval(() => {
      setRecordingElapsedMs(performance.now() - recordStartTimeRef.current);
    }, 60);
  }, [isRecording, currentItem, project.settings, speechSupported, stopPlayback, showToast]);

  // Stop Recording, process silence trimming, run accuracy check, and IMMEDIATELY save locally
  const stopRecording = useCallback(async () => {
    if (!isRecording || !currentItem) return;
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setLiveMetrics(null);

    const [{ samples: rawSamples, sampleRate: rawRate }, recognizedText] =
      await Promise.all([
        recorderRef.current.stop(),
        project.settings.enableSpeechCheck && speechSupported
          ? recognizerRef.current.stopAndFinalize()
          : Promise.resolve(''),
      ]);

    const targetRate = project.settings.sampleRate;
    const resampledRaw = resampleMono(rawSamples, rawRate, targetRate);

    const processed = processRecordedAudio(resampledRaw, targetRate, {
      autoTrim: project.settings.autoTrim,
      leadingSilenceMs: project.settings.leadingSilenceMs,
      trailingSilenceMs: project.settings.trailingSilenceMs,
      silenceThresholdDb: project.settings.silenceThresholdDb,
      autoNormalize: project.settings.autoNormalize,
    });

    const rawWav = encodeWav16(resampledRaw, targetRate);
    const trimmedWav = encodeWav16(processed.samples, targetRate);
    const peaks = computeWaveformPeaks(processed.samples, 180);
    const env = computeWaveformEnvelope(processed.samples, 600);

    const recognition =
      project.settings.enableSpeechCheck && speechSupported
        ? evaluateReadingAccuracy(
            currentItem.text,
            currentItem.reading,
            recognizedText,
            project.settings.passThresholdPercent,
          )
        : undefined;

    const qualityOk = processed.quality.passed;
    const speechOk = !recognition || recognition.verdict === 'pass';
    const overallPass = qualityOk && speechOk;

    let savedToFolderAt: string | undefined;
    await saveAudioBlobsToDb(currentItem.id, trimmedWav, rawWav);

    if (folderHandle) {
      try {
        await saveWavToLocalFolder(folderHandle, currentItem.id, trimmedWav);
        savedToFolderAt = new Date().toISOString();
        setLastSavedLabel(formatTimeHHMMSS());
      } catch {
        showToast('ローカルフォルダへのWAV保存に失敗しました', 'error');
      }
    }

    const nextStatus =
      overallPass && project.settings.autoAdvanceOnPass
        ? 'approved'
        : overallPass
          ? 'recorded'
          : 'needs_review';

    const meta: RecordingMetadata = {
      recordedAt: new Date().toISOString(),
      sampleRate: targetRate,
      durationMs: processed.trimBounds.trimmedDurationMs,
      trimApplied: project.settings.autoTrim,
      trimBounds: processed.trimBounds,
      quality: processed.quality,
      recognition,
      waveformPeaks: peaks,
      waveformMin: env.min,
      waveformMax: env.max,
      savedToFolderAt,
    };

    const targetId = currentItem.id;
    setTakeCount((c) => c + 1);
    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.map((it) =>
        it.id === targetId ? { ...it, status: nextStatus, recording: meta } : it,
      ),
    }));

    if (overallPass && project.settings.autoAdvanceOnPass) {
      setCurrentIndex((idx) => Math.min(project.items.length - 1, idx + 1));
    } else if (
      project.settings.autoPlayAfterRecord ||
      overallPass ||
      isPartialMatch(processed.quality.passed, recognition) ||
      (processed.quality.passed && recognition && !recognition.recognizedText)
    ) {
      playItemAudio(targetId);
    }
  }, [
    isRecording,
    currentItem,
    project.settings,
    project.items.length,
    speechSupported,
    folderHandle,
    showToast,
    playItemAudio,
  ]);

  const cancelRecording = useCallback(() => {
    if (!isRecording) return;
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    recorderRef.current.cancel();
    recognizerRef.current.abort();
    setIsRecording(false);
    setLiveMetrics(null);
    setLiveTranscript('');
  }, [isRecording]);

  const handleToggleRecord = useCallback(() => {
    if (handsFreeActive) return;
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [handsFreeActive, isRecording, startRecording, stopRecording]);

  // Stop Hands-Free Continuous Recording
  const stopHandsFree = useCallback(() => {
    awaitingDecisionRef.current = false;
    handsFreeActiveRef.current = false;
    continuousVadRef.current.stop();
    continuousSpeechRef.current.stop();
    setHandsFreeActive(false);
    setHandsFreeVadState('listening');
    setHandsFreeFeedback(null);
    setLiveMetrics(null);
    setLiveTranscript('');
  }, []);
  stopHandsFreeRef.current = stopHandsFree;

  // Start Hands-Free Continuous Recording (Always-on PCM + VAD + Speech Match + Auto-Advance)
  const startHandsFree = useCallback(async () => {
    if (handsFreeActive || isRecording) return;
    awaitingDecisionRef.current = false;
    stopPlayback();
    setLiveTranscript('');
    setHandsFreeFeedback(null);

    const cfg = projectRef.current.settings;

    try {
      await continuousVadRef.current.start(
        {
          deviceId: cfg.deviceId || undefined,
          inputGainDb: cfg.inputGainDb,
          autoGainControl: cfg.autoGainControl,
          silenceThresholdDb: cfg.silenceThresholdDb,
          endSilenceMs: HANDS_FREE_END_SILENCE_MS,
          minSpeechMs: 120,
          preRollMs: 400,
        },
        {
          onMetrics: (metrics) => setLiveMetrics(metrics),
          onStateChange: (st) => {
            setHandsFreeVadState(st);
            // New take: wait patiently for pauses until the script is recognised.
            if (st === 'speaking') {
              continuousVadRef.current.setEndSilenceMs(HANDS_FREE_END_SILENCE_MS);
            }
          },
          onUtteranceCaptured: async (rawSamples, rawRate) => {
            continuousVadRef.current.setPaused(true);
            setHandsFreeFeedback({
              type: 'ok',
              text: '発話を切り出しました。読み上げ内容を判定しています...',
            });
            try {
              const latestProject = projectRef.current;
              const idx = safeIndexRef.current;
              const targetItem = latestProject.items[idx];
              if (!targetItem) return;

              const recognizedText =
                latestProject.settings.enableSpeechCheck && speechSupported
                  ? await continuousSpeechRef.current.consumeUtteranceText(1200)
                  : '';

              const targetRate = latestProject.settings.sampleRate;
              const resampledRaw = resampleMono(rawSamples, rawRate, targetRate);
              const processed = processRecordedAudio(resampledRaw, targetRate, {
                autoTrim: latestProject.settings.autoTrim,
                leadingSilenceMs: latestProject.settings.leadingSilenceMs,
                trailingSilenceMs: latestProject.settings.trailingSilenceMs,
                silenceThresholdDb: latestProject.settings.silenceThresholdDb,
                autoNormalize: latestProject.settings.autoNormalize,
              });

              const rawWav = encodeWav16(resampledRaw, targetRate);
              const trimmedWav = encodeWav16(processed.samples, targetRate);
              const peaks = computeWaveformPeaks(processed.samples, 180);
              const env = computeWaveformEnvelope(processed.samples, 600);

              const recognition =
                latestProject.settings.enableSpeechCheck && speechSupported
                  ? evaluateReadingAccuracy(
                      targetItem.text,
                      targetItem.reading,
                      recognizedText,
                      latestProject.settings.passThresholdPercent,
                    )
                  : undefined;

              const qualityOk = processed.quality.passed;
              const speechOk = !recognition || recognition.verdict === 'pass';
              const overallPass = qualityOk && speechOk;

              await saveAudioBlobsToDb(targetItem.id, trimmedWav, rawWav);
              let savedToFolderAt: string | undefined;
              const activeFolder = folderHandleRef.current;
              if (activeFolder) {
                try {
                  await saveWavToLocalFolder(activeFolder, targetItem.id, trimmedWav);
                  savedToFolderAt = new Date().toISOString();
                  setLastSavedLabel(formatTimeHHMMSS());
                } catch {
                  // non-fatal
                }
              }

              const meta: RecordingMetadata = {
                recordedAt: new Date().toISOString(),
                sampleRate: targetRate,
                durationMs: processed.trimBounds.trimmedDurationMs,
                trimApplied: latestProject.settings.autoTrim,
                trimBounds: processed.trimBounds,
                quality: processed.quality,
                recognition,
                waveformPeaks: peaks,
                waveformMin: env.min,
                waveformMax: env.max,
                savedToFolderAt,
              };

              const targetId = targetItem.id;
              setTakeCount((c) => c + 1);
              setProject((prev) => ({
                ...prev,
                updatedAt: new Date().toISOString(),
                items: prev.items.map((it) =>
                  it.id === targetId
                    ? {
                        ...it,
                        status: overallPass
                          ? latestProject.settings.autoAdvanceOnPass
                            ? 'approved'
                            : 'recorded'
                          : 'needs_review',
                        recording: meta,
                      }
                    : it,
                ),
              }));

              if (overallPass) {
                const simLabel =
                  recognition && recognition.verdict !== 'unavailable'
                    ? `（一致率 ${recognition.similarity}%）`
                    : '';
                if (!latestProject.settings.autoAdvanceOnPass || !recognition) {
                  setHandsFreeFeedback({
                    type: 'ok',
                    text: `${targetItem.id} を保存しました${simLabel} — 再生します。L で OK・次へ / J で取り直し`,
                  });
                  awaitingDecisionRef.current = true;
                  playAfterSegmentRef.current = targetItem.id;
                  return;
                }
                setHandsFreeFeedback({
                  type: 'ok',
                  text: `${targetItem.id} を自動切り出し・保存しました${simLabel} → 次の原稿へ進みます`,
                });
                if (idx < latestProject.items.length - 1) {
                  setCurrentIndex(idx + 1);
                } else {
                  showToast('最後の原稿まで自動収録が完了しました！', 'success');
                  stopHandsFree();
                  return;
                }
              } else {
                const speechErr = continuousSpeechRef.current.getLastError();
                let reason = '';
                if (!qualityOk) {
                  reason = `音質エラー: ${processed.quality.issues[0]?.message ?? '音割れまたは無音'}`;
                } else if (recognition && !recognition.recognizedText) {
                  reason = speechErr
                    ? `音声認識エラー (${speechErr}): 設定で「読み上げ一致判定」をOFFにすると音声認識なしで自動収録できます`
                    : '音声認識の結果を取得できませんでした（句点で長く間を空けず、そのまま続けて読み上げてください）';
                } else if (recognition) {
                  reason = `一致率 ${recognition.similarity}%（合格ライン ${latestProject.settings.passThresholdPercent}%）— 認識:「${recognition.recognizedText}」`;
                }
                if (qualityOk && recognition && !recognition.recognizedText) {
                  // Short or whispered words are often not recognised at all;
                  // the audio may still be fine, so let the user judge by ear.
                  setHandsFreeFeedback({
                    type: 'retry',
                    text: '音声は録れましたが認識できませんでした — 再生します。問題なければ L で OK / J で取り直し',
                  });
                  awaitingDecisionRef.current = true;
                  playAfterSegmentRef.current = targetItem.id;
                } else if (qualityOk && recognition) {
                  // Even when similarity is low (common for whisper voice),
                  // stop and play back so the user can judge by ear.
                  setHandsFreeFeedback({
                    type: 'retry',
                    text: `認識ズレ（一致率 ${recognition.similarity}%）— 再生します。誤認識なら L で OK / J で取り直し`,
                  });
                  awaitingDecisionRef.current = true;
                  playAfterSegmentRef.current = targetItem.id;
                } else {
                  setHandsFreeFeedback({
                    type: 'retry',
                    text: `再挑戦してください — ${reason}`,
                  });
                }
              }
            } finally {
              if (!(projectRef.current.settings.enableSpeechCheck && speechSupported)) {
                continuousSpeechRef.current.clearBuffer();
              }
              if (awaitingDecisionRef.current) {
                // Usable take captured: stop listening; Enter = OK & next, Space = retake.
                stopHandsFreeRef.current();
              } else {
                continuousVadRef.current.setPaused(false);
              }
              const playId = playAfterSegmentRef.current;
              playAfterSegmentRef.current = null;
              if (playId) void playItemAudioRef.current(playId);
            }
          },
        },
      );
    } catch (err) {
      showToast(
        `ハンズフリー収録の開始に失敗しました: ${(err as Error).message}`,
        'error',
      );
      return;
    }

    if (cfg.enableSpeechCheck && speechSupported) {
      setSpeechErrorCode(null);
      continuousSpeechRef.current.start(
        cfg.recognitionLang,
        (text) => {
          setLiveTranscript(text);
          // Once what was heard matches the script, close the take quickly.
          const latest = projectRef.current;
          const target = latest.items[safeIndexRef.current];
          if (target && text) {
            const ev = evaluateReadingAccuracy(
              target.text,
              target.reading,
              text,
              latest.settings.passThresholdPercent,
            );
            if (ev.verdict === 'pass') {
              continuousVadRef.current.setEndSilenceMs(MATCHED_END_SILENCE_MS);
            }
          }
        },
        (errCode) => {
          setSpeechErrorCode(errCode);
        },
      );
    }

    setHandsFreeActive(true);
    setHandsFreeVadState('listening');
  }, [handsFreeActive, isRecording, speechSupported, stopPlayback, showToast, stopHandsFree]);

  const handleToggleHandsFree = useCallback(() => {
    if (handsFreeActive) {
      stopHandsFree();
    } else {
      startHandsFree();
    }
  }, [handsFreeActive, startHandsFree, stopHandsFree]);

  // Discard recording for current item
  const handleDiscardRecording = useCallback(async () => {
    if (!currentItem || isRecording) return;
    stopPlayback();
    await deleteAudioBlobsFromDb(currentItem.id);
    if (folderHandle) {
      await deleteWavFromLocalFolder(folderHandle, currentItem.id);
    }
    const targetId = currentItem.id;
    setTakeCount((c) => c + 1);
    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.map((it) =>
        it.id === targetId ? { ...it, status: 'pending', recording: undefined } : it,
      ),
    }));
  }, [currentItem, isRecording, stopPlayback, folderHandle]);

  // Approve current item and jump to next
  const handleApproveAndNext = useCallback(() => {
    if (!currentItem?.recording || isRecording) return;
    stopPlayback();
    const targetId = currentItem.id;
    setTakeCount((c) => c + 1);
    setProject((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.map((it) =>
        it.id === targetId ? { ...it, status: 'approved' } : it,
      ),
    }));
    setCurrentIndex((idx) => Math.min(project.items.length - 1, idx + 1));
    // Go straight into recording/listening for the next script so the user
    // doesn't have to press L and then J every time.
    if (safeIndexRef.current < project.items.length - 1) {
      if (projectRef.current.settings.triggerMode === 'manual') {
        if (projectRef.current.settings.recordMode !== 'hold') {
          void startRecording();
        }
      } else if (!handsFreeActiveRef.current) {
        void startHandsFree();
      }
    }
  }, [
    currentItem,
    isRecording,
    stopPlayback,
    project.items.length,
    startRecording,
    startHandsFree,
  ]);

  // Re-trim current item immediately when user adjusts silence sliders or toggles autoTrim
  const handleUpdateSilenceSettings = useCallback(
    async (patch: Partial<CorpusSettings>) => {
      const nextSettings = { ...project.settings, ...patch };
      if (patch.inputGainDb !== undefined) {
        recorderRef.current.setInputGainDb(patch.inputGainDb);
        continuousVadRef.current.setInputGainDb(patch.inputGainDb);
      }
      if (patch.silenceThresholdDb !== undefined) {
        continuousVadRef.current.setSilenceThresholdDb(patch.silenceThresholdDb);
      }
      if (patch.triggerMode !== undefined && patch.triggerMode !== project.settings.triggerMode) {
        if (handsFreeActiveRef.current) stopHandsFree();
        if (isRecording) cancelRecording();
      }
      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        settings: nextSettings,
      }));

      // Only re-trim if trim/normalize parameters changed
      const needsReprocess =
        patch.autoTrim !== undefined ||
        patch.leadingSilenceMs !== undefined ||
        patch.trailingSilenceMs !== undefined ||
        patch.silenceThresholdDb !== undefined ||
        patch.autoNormalize !== undefined;
      if (!needsReprocess || !currentItem?.recording) return;
      const rawBlob = await loadRawWavFromDb(currentItem.id);
      if (!rawBlob) return;

      try {
        const buf = await rawBlob.arrayBuffer();
        const { samples, sampleRate } = decodeWav16(buf);
        const processed = processRecordedAudio(samples, sampleRate, {
          autoTrim: nextSettings.autoTrim,
          leadingSilenceMs: nextSettings.leadingSilenceMs,
          trailingSilenceMs: nextSettings.trailingSilenceMs,
          silenceThresholdDb: nextSettings.silenceThresholdDb,
          autoNormalize: nextSettings.autoNormalize,
        });

        const trimmedWav = encodeWav16(processed.samples, sampleRate);
        const peaks = computeWaveformPeaks(processed.samples, 180);
        const env = computeWaveformEnvelope(processed.samples, 600);
        await saveAudioBlobsToDb(currentItem.id, trimmedWav);

        let savedToFolderAt = currentItem.recording.savedToFolderAt;
        if (folderHandle) {
          await saveWavToLocalFolder(folderHandle, currentItem.id, trimmedWav);
          savedToFolderAt = new Date().toISOString();
          setLastSavedLabel(formatTimeHHMMSS());
        }

        const targetId = currentItem.id;
        setProject((prev) => ({
          ...prev,
          updatedAt: new Date().toISOString(),
          items: prev.items.map((it) =>
            it.id === targetId && it.recording
              ? {
                  ...it,
                  recording: {
                    ...it.recording,
                    durationMs: processed.trimBounds.trimmedDurationMs,
                    trimApplied: nextSettings.autoTrim,
                    trimBounds: processed.trimBounds,
                    quality: processed.quality,
                    waveformPeaks: peaks,
                    waveformMin: env.min,
                    waveformMax: env.max,
                    savedToFolderAt,
                  },
                }
              : it,
          ),
        }));
      } catch {
        // Ignore decode errors on non-PCM blobs
      }
    },
    [project.settings, currentItem, folderHandle, stopHandsFree, isRecording, cancelRecording],
  );

  // Jump to next unrecorded item
  const handleJumpNextUnrecorded = useCallback(() => {
    if (isRecording) return;
    const after = project.items.findIndex(
      (it, idx) => idx > safeIndex && it.status === 'pending',
    );
    if (after >= 0) {
      setCurrentIndex(after);
      return;
    }
    const fromStart = project.items.findIndex((it) => it.status === 'pending');
    if (fromStart >= 0) {
      setCurrentIndex(fromStart);
    } else {
      showToast('未録音の原稿はありません！すべて録音済みです', 'success');
    }
  }, [isRecording, project.items, safeIndex, showToast]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (showSettings) setShowSettings(false);
        else if (showImport) setShowImport(false);
        else if (showShortcuts) setShowShortcuts(false);
        else if (handsFreeActive) stopHandsFree();
        else if (isRecording) cancelRecording();
        return;
      }

      if (showSettings || showImport || showShortcuts) return;
      if (isInputFocused(e.target)) return;

      if (e.code === 'Space' || e.code === 'KeyJ') {
        e.preventDefault();
        if (e.repeat) return;
        if (project.settings.triggerMode === 'manual') {
          if (handsFreeActive) {
            stopHandsFree();
          } else if (project.settings.recordMode === 'hold') {
            if (!isRecording) {
              holdKeyCodeRef.current = e.code;
              void startRecording();
            }
          } else {
            handleToggleRecord();
          }
        } else {
          // Auto voice-triggered mode
          if (isRecording) handleToggleRecord();
          else handleToggleHandsFree();
        }
        return;
      }
      if (e.code === 'KeyK') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }
      if (e.code === 'KeyL' || e.key === 'Enter') {
        e.preventDefault();
        handleApproveAndNext();
        return;
      }

      const lower = e.key.toLowerCase();
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleDiscardRecording();
      } else if (lower === 'p') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!isRecording) setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isRecording)
          setCurrentIndex((i) => Math.min(project.items.length - 1, i + 1));
      } else if (lower === 'u') {
        e.preventDefault();
        handleJumpNextUnrecorded();
      } else if (lower === 't') {
        e.preventDefault();
        handleUpdateSilenceSettings({ autoTrim: !project.settings.autoTrim });
      } else if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        project.settings.triggerMode === 'manual' &&
        project.settings.recordMode === 'hold' &&
        holdKeyCodeRef.current === e.code
      ) {
        holdKeyCodeRef.current = null;
        if (isRecording) {
          stopRecording();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    showSettings,
    showImport,
    showShortcuts,
    isRecording,
    handsFreeActive,
    project.settings.triggerMode,
    project.settings.recordMode,
    project.settings.autoTrim,
    project.items.length,
    cancelRecording,
    stopHandsFree,
    handleToggleHandsFree,
    startRecording,
    stopRecording,
    handleToggleRecord,
    handleApproveAndNext,
    handleDiscardRecording,
    handleTogglePlay,
    handleJumpNextUnrecorded,
    handleUpdateSilenceSettings,
  ]);

  const handleImportItems = async (
    newItems: CorpusItem[],
    mode: 'append' | 'replace',
    lang?: 'ja-JP' | 'en-US',
    presetId?: string,
  ) => {
    if (mode === 'replace') {
      await clearAllAudioFromDb();
      setProject((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        items: newItems,
        presetIds: presetId ? [presetId] : undefined,
        settings: lang ? { ...prev.settings, recognitionLang: lang } : prev.settings,
      }));
      setCurrentIndex(0);
    } else {
      setProject((prev) => {
        const existingIds = new Set(prev.items.map((i) => i.id));
        const deduped = newItems.map((it, idx) =>
          existingIds.has(it.id)
            ? { ...it, id: `${it.id}_${prev.items.length + idx + 1}` }
            : it,
        );
        return {
          ...prev,
          updatedAt: new Date().toISOString(),
          items: [...prev.items, ...deduped],
          presetIds:
            presetId && !(prev.presetIds ?? []).includes(presetId)
              ? [...(prev.presetIds ?? []), presetId]
              : prev.presetIds,
        };
      });
    }
    showToast(`${newItems.length}件の原稿を読み込みました`, 'success');
  };

  const handleExportZip = async () => {
    const { exportedCount } = await exportProjectZip(
      project,
      loadTrimmedWavFromDb,
      false,
    );
    showToast(
      `ZIPを出力しました（WAV ${exportedCount}件 + metadata.csv）`,
      'success',
    );
  };

  const isDark = project.settings.theme === 'dark';

  return (
    <div
      className={`flex h-screen flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <Header
        project={project}
        folderName={folderHandle?.name ?? null}
        folderSupported={folderSupported}
        lastSavedLabel={lastSavedLabel}
        onConnectFolder={handleConnectFolder}
        onOpenImport={() => setShowImport(true)}
        onExportZip={handleExportZip}
        onOpenSettings={() => setShowSettings(true)}
        onOpenShortcuts={() => setShowShortcuts(true)}
        onToggleTheme={() =>
          setProject((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
            },
          }))
        }
        onRenameProject={(name) =>
          setProject((prev) => ({ ...prev, name, updatedAt: new Date().toISOString() }))
        }
      />

      {/* Shortcut bar */}
      <div
        className={`hidden border-b px-4 py-1.5 text-[11px] sm:block ${
          isDark
            ? 'border-slate-800 bg-slate-900 text-slate-400'
            : 'border-slate-200 bg-slate-50 text-slate-500'
        }`}
      >
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-start gap-x-4 gap-y-1">
          <span>
            <kbd className="rounded border border-slate-500/30 px-1 font-mono">J</kbd>{' '}
            録音 / 取り直し
          </span>
          <span>
            <kbd className="rounded border border-slate-500/30 px-1 font-mono">K</kbd>{' '}
            再生
          </span>
          <span>
            <kbd className="rounded border border-slate-500/30 px-1 font-mono">L</kbd>{' '}
            OK・次へ
          </span>
          <span>
            <kbd className="rounded border border-slate-500/30 px-1 font-mono">← / →</kbd>{' '}
            前後移動
          </span>
          <span>
            <kbd className="rounded border border-slate-500/30 px-1 font-mono">U</kbd>{' '}
            次の未録音
          </span>
          <span>
            <kbd className="rounded border border-slate-500/30 px-1 font-mono">T</kbd>{' '}
            空白調整ON/OFF
          </span>
          <span>
            <kbd className="rounded border border-slate-500/30 px-1 font-mono">?</kbd>{' '}
            一覧
          </span>
        </div>
      </div>

      {/* One-Click Reconnect Banner for Multi-Day Sessions */}
      {pendingReconnectHandle && !folderHandle && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-amber-500/30 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-300">
          <FolderSync className="h-4 w-4 shrink-0" />
          <span>
            前回の保存先フォルダ「<strong>{pendingReconnectHandle.name}</strong>
            」が見つかりました。ワンクリックで即時ローカル保存を再開できます。
          </span>
          <button
            type="button"
            onClick={() => activateFolderHandle(pendingReconnectHandle)}
            className="rounded-lg bg-amber-500 px-3 py-1 font-bold text-slate-950 hover:bg-amber-400"
          >
            再接続して再開
          </button>
          <button
            type="button"
            onClick={() => setPendingReconnectHandle(null)}
            className="rounded p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Layout */}
      <div className="flex min-h-0 flex-1">
        {/* Left Sidebar */}
        <div className="hidden w-72 shrink-0 md:block lg:w-80">
          <ScriptListSidebar
            items={project.items}
            currentIndex={safeIndex}
            onSelectIndex={(idx) => {
              if (!isRecording) setCurrentIndex(idx);
            }}
            onAddSingleItem={(text, reading) => {
              const id = `UTT_${String(project.items.length + 1).padStart(4, '0')}`;
              setProject((prev) => ({
                ...prev,
                updatedAt: new Date().toISOString(),
                items: [...prev.items, { id, text, reading, status: 'pending' }],
              }));
              setCurrentIndex(project.items.length);
            }}
            onDeleteItem={async (idx) => {
              const target = project.items[idx];
              if (!target || project.items.length <= 1) return;
              await deleteAudioBlobsFromDb(target.id);
              if (folderHandle) {
                await deleteWavFromLocalFolder(folderHandle, target.id);
              }
              setProject((prev) => ({
                ...prev,
                updatedAt: new Date().toISOString(),
                items: prev.items.filter((_, i) => i !== idx),
              }));
              setCurrentIndex((i) => Math.max(0, Math.min(i, project.items.length - 2)));
            }}
            onJumpNextUnrecorded={handleJumpNextUnrecorded}
            theme={project.settings.theme}
          />
        </div>

        {/* Main Studio Workspace */}
        <main className="flex-1 overflow-y-auto">
          {currentItem && (
            <RecordingStage
              item={currentItem}
              itemIndex={safeIndex}
              totalItems={project.items.length}
              settings={project.settings}
              isRecording={isRecording}
              handsFreeActive={handsFreeActive}
              handsFreeVadState={handsFreeVadState}
              handsFreeFeedback={handsFreeFeedback}
              speechErrorCode={speechErrorCode}
              takeCount={takeCount}
              isPlaying={isPlaying}
              liveMetrics={liveMetrics}
              recordingElapsedMs={recordingElapsedMs}
              liveTranscript={liveTranscript}
              playbackProgress={playbackProgress}
              onToggleRecord={handleToggleRecord}
              onToggleHandsFree={handleToggleHandsFree}
              onTogglePlay={handleTogglePlay}
              onDiscardRecording={handleDiscardRecording}
              onApproveAndNext={handleApproveAndNext}
              onPrev={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              onNext={() =>
                setCurrentIndex((i) => Math.min(project.items.length - 1, i + 1))
              }
              onUpdateItemText={(text) => {
                const targetId = currentItem.id;
                setProject((prev) => ({
                  ...prev,
                  updatedAt: new Date().toISOString(),
                  items: prev.items.map((it) =>
                    it.id === targetId ? { ...it, text } : it,
                  ),
                }));
              }}
              onUpdateSilenceSettings={handleUpdateSilenceSettings}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-md border px-4 py-2.5 text-xs font-bold shadow-xl ${
            toast.type === 'error'
              ? 'border-rose-500/50 bg-rose-950 text-rose-200'
              : toast.type === 'success'
                ? 'border-emerald-500/50 bg-emerald-950 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-100'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modals */}
      {showSettings && (
        <SettingsModal
          settings={project.settings}
          onChange={(next) => {
            recorderRef.current.setInputGainDb(next.inputGainDb);
            continuousVadRef.current.setInputGainDb(next.inputGainDb);
            continuousVadRef.current.setSilenceThresholdDb(next.silenceThresholdDb);
            if (next.triggerMode !== project.settings.triggerMode) {
              if (handsFreeActiveRef.current) stopHandsFree();
              if (isRecording) cancelRecording();
            }
            setProject((prev) => ({
              ...prev,
              updatedAt: new Date().toISOString(),
              settings: next,
            }));
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showImport && (
        <ImportModal
          existingCount={project.items.length}
          theme={project.settings.theme}
          onImport={handleImportItems}
          onClose={() => setShowImport(false)}
        />
      )}

      {showShortcuts && (
        <ShortcutsModal
          theme={project.settings.theme}
          onClose={() => setShowShortcuts(false)}
        />
      )}
    </div>
  );
}
