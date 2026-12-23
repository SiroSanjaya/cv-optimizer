import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
} from "recharts";
import { Header } from "../components/Header";
import { useAuth } from "../context/AuthContextValue";
import { getSessionCvSkills } from "../lib/sessionProfile";
import {
  startMockInterviewSession,
  evaluateMockInterviewAnswer,
  getCareerProfile,
  getCvVersions,
  getSavedJobs,
  getApplications,
  type MockInterviewQuestion,
  type InterviewEvaluation,
  type SavedJob,
  type ApplicationItem,
} from "../lib/api";
import {
  blobToBase64,
  calculateAnswerDeliveryMetrics,
  countLongPauses,
  pickBestSpeechVoice,
  type AnswerDeliveryMetrics,
} from "../lib/interviewDelivery";
import {
  Sparkles,
  Mic,
  MicOff,
  VolumeX,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  Award,
  ChevronRight,
  Check,
  BrainCircuit,
  MessageSquare,
  Eye,
  EyeOff,
  Languages,
  Volume2 as VolumeIcon,
  Radio,
  Video,
  VideoOff,
  Copy,
  Building2,
  Briefcase,
  ShieldCheck,
  UserCheck,
  Activity,
  Gauge,
} from "lucide-react";

import { mergeSpeechSegments } from "../lib/speechTranscript";

interface SpeechRecognitionResultLike {
  0: { transcript: string };
  isFinal?: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface FinalizedRecording {
  blob: Blob | null;
  url: string | null;
  durationMs: number;
}

interface EvaluationHistoryItem {
  question: MockInterviewQuestion;
  answer: string;
  evaluation: InterviewEvaluation;
  audioUrl?: string;
  deliveryMetrics?: AnswerDeliveryMetrics;
}

const MAX_AUDIO_FALLBACK_BYTES = 2_800_000;
const SILENCE_TRIGGER_MS = 4500;
const AUTO_SUBMIT_COUNTDOWN_SEC = 3;
const WAVEFORM_BAR_COUNT = 18;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const browserWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function InterviewPage() {
  const { user } = useAuth();

  // Setup state
  const [role, setRole] = useState(
    () => sessionStorage.getItem("interview_target_role") || "Software Engineer"
  );
  const [companyName, setCompanyName] = useState(
    () => sessionStorage.getItem("interview_target_company") || ""
  );
  const [level, setLevel] = useState("Mid-Level");
  const [interviewType, setInterviewType] = useState<
    "technical" | "behavioral" | "system_design" | "mixed"
  >("mixed");
  const [questionCount, setQuestionCount] = useState(3);
  const [language, setLanguage] = useState<"id" | "en">("id");
  const [customJobDesc, setCustomJobDesc] = useState(
    () => sessionStorage.getItem("interview_target_job") || ""
  );

  // Quick-fill jobs/applications from account
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [savedApps, setSavedApps] = useState<ApplicationItem[]>([]);

  // Voice & recording preferences
  const speechSupported =
    typeof window !== "undefined" && Boolean(getSpeechRecognitionConstructor());
  const speechOutputSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const audioRecordingSupported =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const [voiceMode, setVoiceMode] = useState(
    () =>
      typeof window !== "undefined" &&
      (Boolean(getSpeechRecognitionConstructor()) ||
        (typeof MediaRecorder !== "undefined" &&
          Boolean(navigator.mediaDevices?.getUserMedia)))
  );
  const [recordAudioLocally, setRecordAudioLocally] = useState(() => audioRecordingSupported);
  const [autoSubmitOnSilence, setAutoSubmitOnSilence] = useState(true);
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    speechOutputSupported ? window.speechSynthesis.getVoices() : []
  );

  // Pre-flight hardware check state
  const [isTestingHardware, setIsTestingHardware] = useState(false);
  const [micTestLevel, setMicTestLevel] = useState(0);
  const [hardwareStatus, setHardwareStatus] = useState<string | null>(null);
  const testMicStreamRef = useRef<MediaStream | null>(null);
  const testMicAudioCtxRef = useRef<AudioContext | null>(null);
  const testMicRafRef = useRef<number | null>(null);
  const testMicTimeoutRef = useRef<number | null>(null);

  // Optional local camera preview (never uploaded)
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);

  // Flow state
  const [step, setStep] = useState<"setup" | "interviewing" | "completed">("setup");
  const [loading, setLoading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<MockInterviewQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeQuestion, setActiveQuestion] = useState<MockInterviewQuestion | null>(null);
  const [isFollowUp, setIsFollowUp] = useState(false);
  const [followUpDepth, setFollowUpDepth] = useState(0);
  const [showQuestionText, setShowQuestionText] = useState(true);

  // Answering & evaluation state
  const [userAnswer, setUserAnswer] = useState("");
  const [currentEvaluation, setCurrentEvaluation] = useState<InterviewEvaluation | null>(null);
  const [evaluationsHistory, setEvaluationsHistory] = useState<EvaluationHistoryItem[]>([]);

  // Audio / Speech-to-text state
  const [isRecording, setIsRecording] = useState(false);
  const [isStartingRecording, setIsStartingRecording] = useState(false);
  const [isFinalizingRecording, setIsFinalizingRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const [recordingElapsedSeconds, setRecordingElapsedSeconds] = useState(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(() =>
    Array.from({ length: WAVEFORM_BAR_COUNT }, () => 12)
  );
  const [autoSubmitCountdown, setAutoSubmitCountdown] = useState<number | null>(null);
  const [deliveryMetrics, setDeliveryMetrics] = useState<AnswerDeliveryMetrics | null>(null);
  const [deliveryWarning, setDeliveryWarning] = useState<string | null>(null);

  // Mode layar penuh: sesi dijeda kalau peserta keluar
  const [isPaused, setIsPaused] = useState(false);
  const pausedRef = useRef(false);
  const pausedAtRef = useRef<number | null>(null);
  const transcriptEditedRef = useRef(false);

  // Refs for race-free audio lifecycle
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechAnswerRef = useRef("");
  const answerSilenceTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioBlobRef = useRef<Blob | null>(null);
  const audioUrlsRef = useRef(new Set<string>());
  const recordingStartedAtRef = useRef<number | null>(null);
  const recordedDurationMsRef = useRef(0);
  const discardActiveRecordingRef = useRef(false);
  const recordingAttemptRef = useRef(0);
  const recorderStopPromiseRef = useRef<Promise<FinalizedRecording> | null>(null);
  const recorderStopResolverRef = useRef<((value: FinalizedRecording) => void) | null>(null);
  const liveAudioCtxRef = useRef<AudioContext | null>(null);
  const liveWaveformRafRef = useRef<number | null>(null);
  const speechKeepAliveRef = useRef<number | null>(null);
  const handleSubmitAnswerRef = useRef<() => Promise<void>>(async () => { });
  const startRecordingRef = useRef<() => Promise<void>>(async () => { });
  const attachRecognitionRef = useRef<() => void>(() => { });

  // Load voices & subscribe to voiceschanged
  useEffect(() => {
    if (!speechOutputSupported) return;
    const syncVoices = () => {
      const available = window.speechSynthesis.getVoices();
      if (available.length) setVoices(available);
    };
    syncVoices();
    window.speechSynthesis.addEventListener("voiceschanged", syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", syncVoices);
    };
  }, [speechOutputSupported]);

  // Clear one-time handoff sessionStorage & load saved jobs/apps for quick-fill
  useEffect(() => {
    sessionStorage.removeItem("interview_target_job");
    sessionStorage.removeItem("interview_target_role");
    sessionStorage.removeItem("interview_target_company");

    if (!user?.id) return;
    let active = true;
    void Promise.allSettled([getSavedJobs(), getApplications()]).then(([jobsRes, appsRes]) => {
      if (!active) return;
      if (jobsRes.status === "fulfilled") setSavedJobs(jobsRes.value.slice(0, 6));
      if (appsRes.status === "fulfilled") setSavedApps(appsRes.value.slice(0, 6));
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const stopWaveformMonitor = useCallback(() => {
    if (liveWaveformRafRef.current !== null) {
      window.cancelAnimationFrame(liveWaveformRafRef.current);
      liveWaveformRafRef.current = null;
    }
    if (liveAudioCtxRef.current) {
      void liveAudioCtxRef.current.close().catch(() => { });
      liveAudioCtxRef.current = null;
    }
    setWaveformBars(Array.from({ length: WAVEFORM_BAR_COUNT }, () => 12));
  }, []);

  const startWaveformMonitor = useCallback(
    (stream: MediaStream) => {
      stopWaveformMonitor();
      const browserWindow = window as Window & {
        webkitAudioContext?: typeof AudioContext;
      };
      const AudioCtx = window.AudioContext ?? browserWindow.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);
        liveAudioCtxRef.current = ctx;

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          const nextBars: number[] = [];
          const stepSize = Math.max(1, Math.floor(data.length / WAVEFORM_BAR_COUNT));
          for (let i = 0; i < WAVEFORM_BAR_COUNT; i += 1) {
            const val = data[Math.min(data.length - 1, i * stepSize)] ?? 0;
            nextBars.push(Math.max(12, Math.min(100, Math.round((val / 255) * 100))));
          }
          setWaveformBars(nextBars);
          liveWaveformRafRef.current = window.requestAnimationFrame(tick);
        };
        liveWaveformRafRef.current = window.requestAnimationFrame(tick);
      } catch {
        // Ignore visualizer failure if AudioContext is blocked
      }
    },
    [stopWaveformMonitor]
  );

  const clearAnswerSilenceTimer = useCallback(() => {
    if (answerSilenceTimerRef.current !== null) {
      window.clearTimeout(answerSilenceTimerRef.current);
      answerSilenceTimerRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setAutoSubmitCountdown(null);
  }, []);

  const stopHardwareTest = useCallback(() => {
    if (testMicTimeoutRef.current !== null) {
      window.clearTimeout(testMicTimeoutRef.current);
      testMicTimeoutRef.current = null;
    }
    if (testMicRafRef.current !== null) {
      window.cancelAnimationFrame(testMicRafRef.current);
      testMicRafRef.current = null;
    }
    if (testMicAudioCtxRef.current) {
      void testMicAudioCtxRef.current.close().catch(() => { });
      testMicAudioCtxRef.current = null;
    }
    testMicStreamRef.current?.getTracks().forEach((t) => t.stop());
    testMicStreamRef.current = null;
    setIsTestingHardware(false);
    setMicTestLevel(0);
  }, []);

  const stopCamera = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setCameraEnabled(false);
  }, []);

  const toggleCamera = async () => {
    if (cameraEnabled) {
      stopCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Kamera tidak didukung di browser ini.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      cameraStreamRef.current = stream;
      setCameraEnabled(true);
      window.requestAnimationFrame(() => {
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
        }
      });
    } catch {
      toast.error("Izin kamera ditolak atau kamera tidak ditemukan.");
    }
  };

  useEffect(() => {
    if (cameraEnabled && videoPreviewRef.current && cameraStreamRef.current) {
      videoPreviewRef.current.srcObject = cameraStreamRef.current;
    }
  }, [cameraEnabled, step]);

  const stopSpeechOutput = useCallback(() => {
    if (speechKeepAliveRef.current !== null) {
      window.clearInterval(speechKeepAliveRef.current);
      speechKeepAliveRef.current = null;
    }
    if (speechOutputSupported) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, [speechOutputSupported]);

  const speakText = useCallback(
    (text: string, onComplete?: () => void) => {
      if (!speechOutputSupported || !text.trim()) {
        onComplete?.();
        return;
      }

      stopSpeechOutput();
      const utterance = new SpeechSynthesisUtterance(text);
      const locale = language === "id" ? "id-ID" : "en-US";
      utterance.lang = locale;
      utterance.rate = speechRate;
      utterance.pitch = 1;

      const availableVoices = voices.length ? voices : window.speechSynthesis.getVoices();
      const bestVoice = pickBestSpeechVoice(availableVoices, language);
      if (bestVoice) utterance.voice = bestVoice;

      let finished = false;
      const finishOnce = (invokeComplete: boolean) => {
        if (finished) return;
        finished = true;
        if (speechKeepAliveRef.current !== null) {
          window.clearInterval(speechKeepAliveRef.current);
          speechKeepAliveRef.current = null;
        }
        setIsSpeaking(false);
        if (invokeComplete) onComplete?.();
      };

      utterance.onstart = () => {
        setIsSpeaking(true);
        // Chromium workaround: keep long speech synthesis utterances from pausing silently
        speechKeepAliveRef.current = window.setInterval(() => {
          if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
            window.speechSynthesis.pause();
            window.speechSynthesis.resume();
          }
        }, 10000);
      };
      utterance.onend = () => finishOnce(true);
      utterance.onerror = () => finishOnce(false);

      window.speechSynthesis.speak(utterance);
    },
    [language, speechOutputSupported, speechRate, stopSpeechOutput, voices]
  );

  const unlockSpeechSynthesis = useCallback(() => {
    if (!speechOutputSupported) return;
    try {
      window.speechSynthesis.cancel();
      const primer = new SpeechSynthesisUtterance("");
      primer.volume = 0;
      window.speechSynthesis.speak(primer);
    } catch {
      // Ignore unlock failures
    }
  }, [speechOutputSupported]);

  const discardCurrentRecording = useCallback(() => {
    clearAnswerSilenceTimer();
    stopWaveformMonitor();
    recordingAttemptRef.current += 1;
    discardActiveRecordingRef.current = true;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    try {
      recognition?.stop();
    } catch {
      // ignore
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    recorderStopResolverRef.current?.({ blob: null, url: null, durationMs: 0 });
    recorderStopResolverRef.current = null;
    recorderStopPromiseRef.current = null;

    audioStreamRef.current?.getTracks().forEach((track) => track.stop());
    audioStreamRef.current = null;
    recorderRef.current = null;
    audioChunksRef.current = [];
    audioBlobRef.current = null;
    recordingStartedAtRef.current = null;
    recordedDurationMsRef.current = 0;
    setRecordingUrl((prev) => {
      if (prev) {
        URL.revokeObjectURL(prev);
        audioUrlsRef.current.delete(prev);
      }
      return null;
    });
    setRecordedDurationMs(0);
    setRecordingElapsedSeconds(0);
    setIsRecording(false);
    setIsStartingRecording(false);
    setIsFinalizingRecording(false);
    setDeliveryMetrics(null);
    setDeliveryWarning(null);
  }, [clearAnswerSilenceTimer, stopWaveformMonitor]);

  const discardSessionRecordings = useCallback(() => {
    discardCurrentRecording();
    for (const url of audioUrlsRef.current) URL.revokeObjectURL(url);
    audioUrlsRef.current.clear();
  }, [discardCurrentRecording]);

  const clearCurrentAnswerAudio = useCallback(() => {
    clearAnswerSilenceTimer();
    setRecordingUrl(null);
    setRecordedDurationMs(0);
    setRecordingElapsedSeconds(0);
    setDeliveryMetrics(null);
    setDeliveryWarning(null);
    audioBlobRef.current = null;
    recordedDurationMsRef.current = 0;
    recorderStopPromiseRef.current = null;
    recorderStopResolverRef.current = null;
  }, [clearAnswerSilenceTimer]);

  const stopRecordingAndFinalize = useCallback(async (): Promise<FinalizedRecording> => {
    clearAnswerSilenceTimer();
    stopWaveformMonitor();

    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }

    const recorder = recorderRef.current;
    const pendingPromise = recorderStopPromiseRef.current;
    if (recorder && recorder.state !== "inactive") {
      setIsFinalizingRecording(true);
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);

    if (pendingPromise) {
      const result = await Promise.race([
        pendingPromise,
        new Promise<FinalizedRecording>((resolve) => {
          window.setTimeout(() => {
            resolve({
              blob: audioBlobRef.current,
              url: null,
              durationMs: recordedDurationMsRef.current,
            });
          }, 1800);
        }),
      ]);
      setIsFinalizingRecording(false);
      return result;
    }

    setIsFinalizingRecording(false);
    return {
      blob: audioBlobRef.current,
      url: recordingUrl,
      durationMs: recordedDurationMsRef.current,
    };
  }, [clearAnswerSilenceTimer, recordingUrl, stopWaveformMonitor]);

  const scheduleSilenceAutoSubmit = useCallback(() => {
    if (!autoSubmitOnSilence) return;
    clearAnswerSilenceTimer();

    answerSilenceTimerRef.current = window.setTimeout(() => {
      answerSilenceTimerRef.current = null;
      const transcript = speechAnswerRef.current.trim();
      if (transcript.length < 6 && !recorderRef.current) return;

      let remaining = AUTO_SUBMIT_COUNTDOWN_SEC;
      setAutoSubmitCountdown(remaining);
      countdownIntervalRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          if (countdownIntervalRef.current !== null) {
            window.clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          setAutoSubmitCountdown(null);
          void handleSubmitAnswerRef.current();
        } else {
          setAutoSubmitCountdown(remaining);
        }
      }, 1000);
    }, SILENCE_TRIGGER_MS);
  }, [autoSubmitOnSilence, clearAnswerSilenceTimer]);

  const attachRecognition = useCallback(() => {
    const SpeechRecognition = getSpeechRecognitionConstructor();
    if (!SpeechRecognition || pausedRef.current) return;
    const recognition = new SpeechRecognition();
    recognition.lang = language === "id" ? "id-ID" : "en-US";
    recognition.continuous = true;
    const baseTranscript = speechAnswerRef.current.trim();
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      const finals: string[] = [];
      let interimTranscript = "";

      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript?.trim();
        if (!text) continue;
        if (result.isFinal) finals.push(text);
        else interimTranscript = text;
      }

      speechAnswerRef.current = [baseTranscript, mergeSpeechSegments(finals)]
        .filter(Boolean)
        .join(" ");

      const stableTranscript = speechAnswerRef.current.trim();
      const preview = interimTranscript
        ? [stableTranscript, interimTranscript].filter(Boolean).join(" ")
        : stableTranscript;
      setUserAnswer(preview);

      scheduleSilenceAutoSubmit();
    };

    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      // If MediaRecorder is running, keep recording audio! Gemini can transcribe it as fallback.
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        if (event.error === "not-allowed") {
          void stopRecordingAndFinalize();
          setSessionError(
            language === "id"
              ? "Izin mikrofon ditolak. Izinkan mikrofon di browser atau gunakan jawaban teks."
              : "Microphone access denied. Allow mic access or switch to text."
          );
        }
        return;
      }
      clearAnswerSilenceTimer();
      setIsRecording(false);
      if (event.error === "not-allowed") {
        setSessionError(
          language === "id"
            ? "Izin mikrofon ditolak. Izinkan akses mikrofon di browser atau gunakan jawaban teks."
            : "Microphone access denied. Allow mic access or use text."
        );
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        // If user didn't stop manually and MediaRecorder isn't active, end recording state cleanly
        if (!recorderRef.current || recorderRef.current.state === "inactive") {
          clearAnswerSilenceTimer();
          setIsRecording(false);
        }
      }
    };

    recognitionRef.current = recognition;
    setUserAnswer(speechAnswerRef.current);
    recognition.start();
  }, [
    clearAnswerSilenceTimer,
    language,
    scheduleSilenceAutoSubmit,
    stopRecordingAndFinalize,
  ]);

  useEffect(() => {
    attachRecognitionRef.current = attachRecognition;
  }, [attachRecognition]);

  const startRecording = useCallback(async () => {
    if (pausedRef.current || isRecording || isStartingRecording || isSpeaking) return;
    const SpeechRecognition = getSpeechRecognitionConstructor();
    const shouldRecordAudio = recordAudioLocally || !SpeechRecognition;

    if (!SpeechRecognition && !audioRecordingSupported) {
      setSessionError(
        language === "id"
          ? "Browser ini belum mendukung mikrofon/input suara. Gunakan mode jawaban teks."
          : "This browser does not support voice recording. Switch to text answers."
      );
      setVoiceMode(false);
      return;
    }

    discardCurrentRecording();
    // Kalau masih ada teks dari rekaman sebelumnya, rekaman baru tidak mencakupnya: pakai teks.
    transcriptEditedRef.current = speechAnswerRef.current.trim().length > 0;
    const recordingAttempt = ++recordingAttemptRef.current;
    setIsStartingRecording(true);
    setSessionError(null);

    try {
      discardActiveRecordingRef.current = false;
      const stream = shouldRecordAudio
        ? await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })
        : null;

      if (recordingAttempt !== recordingAttemptRef.current) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }

      if (stream) {
        startWaveformMonitor(stream);
        const preferredMimeType = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/mp4",
        ].find((mimeType) => MediaRecorder.isTypeSupported(mimeType));
        const recorder = preferredMimeType
          // Bitrate rendah supaya jawaban panjang tetap muat dikirim ke AI
          ? new MediaRecorder(stream, { mimeType: preferredMimeType, audioBitsPerSecond: 32_000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });

        audioStreamRef.current = stream;
        audioChunksRef.current = [];
        recordingStartedAtRef.current = Date.now();
        recorderRef.current = recorder;

        recorderStopPromiseRef.current = new Promise<FinalizedRecording>((resolve) => {
          recorderStopResolverRef.current = resolve;
        });

        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) audioChunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          const durationMs = recordingStartedAtRef.current
            ? Date.now() - recordingStartedAtRef.current
            : 0;
          recordingStartedAtRef.current = null;
          audioStreamRef.current?.getTracks().forEach((track) => track.stop());
          audioStreamRef.current = null;
          stopWaveformMonitor();

          let finalized: FinalizedRecording = { blob: null, url: null, durationMs: 0 };
          if (!discardActiveRecordingRef.current && audioChunksRef.current.length) {
            const blob = new Blob(audioChunksRef.current, {
              type: recorder.mimeType || "audio/webm",
            });
            if (blob.size > 0) {
              const url = URL.createObjectURL(blob);
              audioUrlsRef.current.add(url);
              audioBlobRef.current = blob;
              recordedDurationMsRef.current = durationMs;
              setRecordingUrl(url);
              setRecordedDurationMs(durationMs);
              setRecordingElapsedSeconds(Math.ceil(durationMs / 1000));
              setDeliveryMetrics(null);
              setDeliveryWarning(null);
              finalized = { blob, url, durationMs };
            }
          }
          audioChunksRef.current = [];
          if (recorderRef.current === recorder) recorderRef.current = null;
          if (!discardActiveRecordingRef.current) setIsFinalizingRecording(false);
          recorderStopResolverRef.current?.(finalized);
          recorderStopResolverRef.current = null;
        };
        recorder.start(250);
        if (pausedRef.current) recorder.pause();
      } else {
        recordingStartedAtRef.current = Date.now();
      }

      attachRecognitionRef.current();

      setIsStartingRecording(false);
      setIsRecording(true);
    } catch (err) {
      if (recordingAttempt !== recordingAttemptRef.current) return;
      recognitionRef.current = null;
      setIsStartingRecording(false);
      setIsRecording(false);
      setIsFinalizingRecording(false);
      discardCurrentRecording();
      setSessionError(
        err instanceof Error
          ? err.message
          : language === "id"
            ? "Mikrofon tidak dapat dimulai."
            : "Could not start the microphone."
      );
    }
  }, [
    audioRecordingSupported,
    clearAnswerSilenceTimer,
    discardCurrentRecording,
    isRecording,
    isSpeaking,
    isStartingRecording,
    language,
    recordAudioLocally,
    scheduleSilenceAutoSubmit,
    startWaveformMonitor,
    stopRecordingAndFinalize,
    stopWaveformMonitor,
  ]);

  useEffect(() => {
    startRecordingRef.current = startRecording;
  }, [startRecording]);

  const handleToggleRecording = async () => {
    if (isRecording) {
      await stopRecordingAndFinalize();
    } else {
      await startRecording();
    }
  };

  const resetSpokenAnswer = () => {
    discardCurrentRecording();
    speechAnswerRef.current = "";
    setUserAnswer("");
    setSessionError(null);
  };

  // Speak question when entering interviewing turn
  useEffect(() => {
    if (step !== "interviewing" || !activeQuestion || !voiceMode) return;
    if (!speechOutputSupported) return;

    const spokenQuestion = isFollowUp
      ? activeQuestion.question
      : language === "id"
        ? `Pertanyaan ${currentIndex + 1}. ${activeQuestion.question}`
        : `Question ${currentIndex + 1}. ${activeQuestion.question}`;

    let cancelled = false;
    let micTimer: number | undefined;
    const speakTimer = window.setTimeout(() => {
      if (cancelled) return;
      speakText(spokenQuestion, () => {
        if (cancelled) return;
        micTimer = window.setTimeout(() => {
          if (!cancelled) void startRecordingRef.current();
        }, 450);
      });
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(speakTimer);
      if (micTimer !== undefined) window.clearTimeout(micTimer);
    };
  }, [
    activeQuestion,
    currentIndex,
    isFollowUp,
    language,
    speakText,
    speechOutputSupported,
    step,
    voiceMode,
  ]);

  // Speak interviewer response after evaluation
  useEffect(() => {
    if (!currentEvaluation || !voiceMode || !speechOutputSupported) return;
    const response = currentEvaluation.interviewerResponse?.trim();
    if (!response) return;

    const timer = window.setTimeout(() => {
      speakText(response);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [currentEvaluation, speakText, speechOutputSupported, voiceMode]);

  // Recording elapsed seconds timer
  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      const startedAt = recordingStartedAtRef.current;
      if (startedAt) {
        setRecordingElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  // Full cleanup on unmount
  useEffect(() => {
    const trackedAudioUrls = audioUrlsRef.current;
    return () => {
      if (answerSilenceTimerRef.current !== null) {
        window.clearTimeout(answerSilenceTimerRef.current);
      }
      if (countdownIntervalRef.current !== null) {
        window.clearInterval(countdownIntervalRef.current);
      }
      if (speechKeepAliveRef.current !== null) {
        window.clearInterval(speechKeepAliveRef.current);
      }
      if (liveWaveformRafRef.current !== null) {
        window.cancelAnimationFrame(liveWaveformRafRef.current);
      }
      if (liveAudioCtxRef.current) {
        void liveAudioCtxRef.current.close().catch(() => { });
      }
      if (testMicTimeoutRef.current !== null) {
        window.clearTimeout(testMicTimeoutRef.current);
      }
      if (testMicRafRef.current !== null) {
        window.cancelAnimationFrame(testMicRafRef.current);
      }
      if (testMicAudioCtxRef.current) {
        void testMicAudioCtxRef.current.close().catch(() => { });
      }
      testMicStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      try {
        recognition?.stop();
      } catch {
        // ignore
      }
      discardActiveRecordingRef.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      audioStreamRef.current?.getTracks().forEach((track) => track.stop());
      for (const url of trackedAudioUrls) URL.revokeObjectURL(url);
      trackedAudioUrls.clear();
    };
  }, []);

  const handleTestHardware = async () => {
    if (isTestingHardware) {
      stopHardwareTest();
      stopSpeechOutput();
      return;
    }

    setSessionError(null);
    setHardwareStatus(null);
    unlockSpeechSynthesis();

    if (speechOutputSupported) {
      speakText(
        language === "id"
          ? "Halo, saya pewawancara AI Anda. Suara dan mikrofon siap digunakan."
          : "Hello, I am your AI interviewer. Your speaker and microphone are ready."
      );
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setHardwareStatus(
        "Speaker diuji. Browser belum mendukung pengujian mikrofon langsung."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      testMicStreamRef.current = stream;
      setIsTestingHardware(true);
      setHardwareStatus("Silakan ucapkan sesuatu selama beberapa detik untuk melihat level mikrofon...");

      const browserWindow = window as Window & {
        webkitAudioContext?: typeof AudioContext;
      };
      const AudioCtx = window.AudioContext ?? browserWindow.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);
        testMicAudioCtxRef.current = ctx;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const loop = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setMicTestLevel(Math.min(100, Math.round((avg / 128) * 100)));
          testMicRafRef.current = window.requestAnimationFrame(loop);
        };
        testMicRafRef.current = window.requestAnimationFrame(loop);
      }

      testMicTimeoutRef.current = window.setTimeout(() => {
        stopHardwareTest();
        setHardwareStatus("Suara AI & mikrofon terverifikasi aktif!");
      }, 6000);
    } catch {
      stopHardwareTest();
      setSessionError(
        "Izin mikrofon ditolak. Mohon izinkan akses mikrofon di browser agar fitur suara berjalan lancar."
      );
    }
  };

  const enterFullscreen = () => {
    if (document.fullscreenElement) return;
    // iPhone tidak mendukung layar penuh untuk halaman; jeda tetap jalan saat pindah tab.
    void document.documentElement.requestFullscreen?.().catch(() => { });
  };

  const pauseSession = useCallback(() => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    pausedAtRef.current = Date.now();
    setIsPaused(true);
    clearAnswerSilenceTimer();
    stopSpeechOutput();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    try {
      recognition?.stop();
    } catch {
      // ignore
    }
    if (recorderRef.current?.state === "recording") recorderRef.current.pause();
  }, [clearAnswerSilenceTimer, stopSpeechOutput]);

  const resumeSession = () => {
    enterFullscreen();
    pausedRef.current = false;
    setIsPaused(false);
    if (isRecording) {
      if (recordingStartedAtRef.current && pausedAtRef.current) {
        recordingStartedAtRef.current += Date.now() - pausedAtRef.current;
      }
      if (recorderRef.current?.state === "paused") recorderRef.current.resume();
      attachRecognitionRef.current();
    } else if (voiceMode && activeQuestion && !currentEvaluation && !userAnswer.trim() && !recordingUrl) {
      speakText(activeQuestion.question, () => void startRecordingRef.current());
    }
    pausedAtRef.current = null;
  };

  useEffect(() => {
    if (step !== "interviewing") return;
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) pauseSession();
    };
    const onVisibilityChange = () => {
      if (document.hidden) pauseSession();
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      pausedRef.current = false;
      setIsPaused(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => { });
    };
  }, [step, pauseSession]);

  const handleStartSession = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    enterFullscreen();
    stopHardwareTest();
    unlockSpeechSynthesis();
    setLoading(true);
    setSessionError(null);

    try {
      let cvSkills: string[] | undefined;
      if (user?.id) {
        cvSkills = getSessionCvSkills(user.id);
        if (!cvSkills?.length) {
          const careerProfile = await getCareerProfile();
          cvSkills = careerProfile?.structuredCv.skills;
          if (!cvSkills?.length) {
            cvSkills = (await getCvVersions())[0]?.structured.skills;
          }
        }
      }

      const generated = await startMockInterviewSession({
        role,
        companyName: companyName.trim() || undefined,
        level,
        type: interviewType,
        language,
        cvSkills,
        jobDescription: customJobDesc || undefined,
        questionCount: 1,
      });

      if (generated && generated.length > 0) {
        discardSessionRecordings();
        speechAnswerRef.current = "";
        setQuestions(generated);
        setCurrentIndex(0);
        setActiveQuestion(generated[0]);
        setIsFollowUp(false);
        setFollowUpDepth(0);
        setCurrentEvaluation(null);
        setUserAnswer("");
        setEvaluationsHistory([]);
        setStep("interviewing");
      }
    } catch (err: unknown) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => { });
      setSessionError(
        err instanceof Error
          ? err.message
          : "Gagal membuat sesi wawancara. Coba lagi."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (evaluating) return;

    let finalized: FinalizedRecording = {
      blob: audioBlobRef.current,
      url: recordingUrl,
      durationMs: recordedDurationMsRef.current,
    };

    if (isRecording || (recorderRef.current && recorderRef.current.state !== "inactive")) {
      finalized = await stopRecordingAndFinalize();
    } else {
      clearAnswerSilenceTimer();
    }

    const answerText = userAnswer.trim() || speechAnswerRef.current.trim();
    const audioBlob = finalized.blob ?? audioBlobRef.current;
    const effectiveAudioUrl = finalized.url ?? recordingUrl ?? undefined;
    const effectiveDurationMs = finalized.durationMs || recordedDurationMsRef.current;

    if (!answerText && !audioBlob) {
      setSessionError(
        language === "id"
          ? "Rekam suara atau tulis jawaban terlebih dahulu sebelum meminta penilaian."
          : "Record your voice or write an answer before requesting evaluation."
      );
      return;
    }

    setEvaluating(true);
    setSessionError(null);
    const currentQ = activeQuestion ?? questions[currentIndex];
    if (!currentQ) {
      setEvaluating(false);
      setSessionError("Pertanyaan aktif tidak ditemukan. Silakan mulai ulang sesi.");
      return;
    }

    try {
      let answerMetrics: AnswerDeliveryMetrics | undefined;
      let answerDeliveryWarning: string | null = null;
      if (audioBlob) {
        let longPauses: number | null = null;
        try {
          longPauses = await countLongPauses(audioBlob);
        } catch {
          answerDeliveryWarning =
            language === "id"
              ? "Deteksi jeda audio tidak tersedia di browser ini; metrik lain tetap dihitung."
              : "Audio pause detection is unavailable in this browser; other metrics remain active.";
        }
        answerMetrics = calculateAnswerDeliveryMetrics(
          answerText,
          effectiveDurationMs,
          longPauses
        );
      }

      // Rekaman suara jadi acuan utama karena transkrip browser sering meleset.
      // Kalau peserta mengedit teksnya sendiri, teks itu yang dipakai.
      let audioPayload: { data: string; mimeType: string } | undefined;
      if (
        audioBlob &&
        audioBlob.size <= MAX_AUDIO_FALLBACK_BYTES &&
        (!transcriptEditedRef.current || !answerText)
      ) {
        const base64 = await blobToBase64(audioBlob);
        audioPayload = {
          data: base64,
          mimeType: audioBlob.type || "audio/webm",
        };
      }

      const evaluation = await evaluateMockInterviewAnswer({
        question: currentQ.question,
        answer: audioPayload ? "" : answerText,
        audioAnswer: audioPayload,
        category: currentQ.category,
        targetSkillOrTopic: currentQ.targetSkillOrTopic,
        role,
        companyName: companyName.trim() || undefined,
        jobDescription: customJobDesc.trim() || undefined,
        conversationHistory: evaluationsHistory.slice(-8).map((item) => ({
          question: item.question.question.slice(0, 1000),
          answer: item.answer.slice(0, 3000),
        })),
        remainingTurns: Math.max(0, questionCount - currentIndex - 1),
        consecutiveProbeCount: followUpDepth,
        language,
      });

      const resolvedAnswer = evaluation.transcript?.trim() || answerText || "(Jawaban suara)";
      if (audioPayload && evaluation.transcript?.trim()) {
        setUserAnswer(evaluation.transcript.trim());
        if (audioBlob && effectiveDurationMs > 0) {
          answerMetrics = calculateAnswerDeliveryMetrics(
            evaluation.transcript.trim(),
            effectiveDurationMs,
            answerMetrics?.longPauses ?? null
          );
        }
      }

      setCurrentEvaluation(evaluation);
      setDeliveryMetrics(answerMetrics ?? null);
      setDeliveryWarning(answerDeliveryWarning);
      setEvaluationsHistory((prev) => [
        ...prev,
        {
          question: currentQ,
          answer: resolvedAnswer,
          evaluation,
          audioUrl: effectiveAudioUrl,
          deliveryMetrics: answerMetrics,
        },
      ]);
    } catch (err: unknown) {
      setSessionError(
        err instanceof Error
          ? err.message
          : "Gagal mengevaluasi jawaban. Coba lagi."
      );
    } finally {
      setEvaluating(false);
    }
  };

  useEffect(() => {
    handleSubmitAnswerRef.current = handleSubmitAnswer;
  });

  const handleContinueInterview = () => {
    unlockSpeechSynthesis();
    const nextTurn = currentEvaluation?.nextQuestion;
    if (!nextTurn) {
      stopSpeechOutput();
      stopCamera();
      setStep("completed");
      return;
    }

    const nextQuestion: MockInterviewQuestion = {
      ...nextTurn,
      id: `adaptive-${currentIndex + 2}-${Date.now()}`,
    };
    clearCurrentAnswerAudio();
    speechAnswerRef.current = "";
    setQuestions((previous) => [...previous, nextQuestion]);
    setCurrentIndex((index) => index + 1);
    setActiveQuestion(nextQuestion);
    setIsFollowUp(currentEvaluation.nextTurnType === "probe");
    setFollowUpDepth((depth) =>
      currentEvaluation.nextTurnType === "probe" ? depth + 1 : 0
    );
    setUserAnswer("");
    setCurrentEvaluation(null);
  };

  // Aggregated Session Analytics
  const sessionSummary = useMemo(() => {
    const count = evaluationsHistory.length;
    if (count === 0) {
      return {
        avgScore: 0,
        passProbability: 0,
        readiness: { overall: 0, technical: 0, behavioral: 0, communication: 0, roleFit: 0 },
        personality: {
          ownership: 0,
          collaboration: 0,
          composure: 0,
          problemSolvingStyle: "—",
          communicationStyle: "—",
          traits: [] as string[],
          summary: "",
        },
        voiceStats: { avgWpm: null as number | null, totalFillers: 0, totalLongPauses: 0, totalSeconds: 0 },
        languageCoaching: {
          grammarAvg: 0,
          vocabularyAvg: 0,
          fluencyAvg: 0,
          hasData: false,
          grammarCorrections: [] as Array<{ original: string; corrected: string; explanation: string }>,
          vocabularyUpgrades: [] as Array<{ casualPhrase: string; professionalPhrase: string; contextTip: string }>,
          answerMistakes: [] as Array<{ mistake: string; betterApproach: string }>,
        },
      };
    }

    const avgScore = Math.round(
      evaluationsHistory.reduce((acc, curr) => acc + curr.evaluation.score, 0) / count
    );
    const passProbability = Math.round(
      evaluationsHistory.reduce(
        (sum, item) => sum + (item.evaluation.hiringEstimate?.probability ?? item.evaluation.score),
        0
      ) / count
    );

    const readinessTotals = evaluationsHistory.reduce(
      (totals, item) => {
        const r = item.evaluation.readiness;
        const starScore = Math.round(
          (Object.values(item.evaluation.starRubric).filter((v) => v.present).length / 4) * 100
        );
        totals.technical += r?.technical ?? item.evaluation.technicalAccuracy.score;
        totals.behavioral += r?.behavioral ?? starScore;
        totals.communication += r?.communication ?? item.evaluation.score;
        totals.roleFit += r?.roleFit ?? item.evaluation.score;
        totals.overall += r?.overall ?? item.evaluation.score;
        return totals;
      },
      { overall: 0, technical: 0, behavioral: 0, communication: 0, roleFit: 0 }
    );

    const personalityItems = evaluationsHistory
      .map((item) => item.evaluation.personalityProfile)
      .filter((p): p is NonNullable<InterviewEvaluation["personalityProfile"]> => Boolean(p));

    const ownership = personalityItems.length
      ? Math.round(personalityItems.reduce((s, p) => s + p.ownershipScore, 0) / personalityItems.length)
      : Math.round(readinessTotals.behavioral / count);
    const collaboration = personalityItems.length
      ? Math.round(personalityItems.reduce((s, p) => s + p.collaborationScore, 0) / personalityItems.length)
      : Math.round(readinessTotals.behavioral / count);
    const composure = personalityItems.length
      ? Math.round(personalityItems.reduce((s, p) => s + p.composureScore, 0) / personalityItems.length)
      : Math.round(readinessTotals.communication / count);

    const lastPersonality = personalityItems[personalityItems.length - 1];
    const traitSet = new Set<string>();
    for (const p of personalityItems) {
      for (const trait of p.observedTraits || []) {
        if (trait.trim()) traitSet.add(trait.trim());
      }
    }

    const deliveryItems = evaluationsHistory
      .map((item) => item.deliveryMetrics)
      .filter((m): m is AnswerDeliveryMetrics => Boolean(m));
    const wpmList = deliveryItems.map((m) => m.wordsPerMinute).filter((v): v is number => v !== null);
    const avgWpm = wpmList.length
      ? Math.round(wpmList.reduce((a, b) => a + b, 0) / wpmList.length)
      : null;
    const totalFillers = deliveryItems.reduce((s, m) => s + m.fillerWords, 0);
    const totalLongPauses = deliveryItems.reduce((s, m) => s + (m.longPauses ?? 0), 0);
    const totalSeconds = Math.round(deliveryItems.reduce((s, m) => s + m.durationSeconds, 0));

    const coachingItems = evaluationsHistory
      .map((item) => item.evaluation.languageCoaching)
      .filter((c): c is NonNullable<InterviewEvaluation["languageCoaching"]> => Boolean(c));
    const grammarAvg = coachingItems.length
      ? Math.round(coachingItems.reduce((s, c) => s + c.grammarScore, 0) / coachingItems.length)
      : 0;
    const vocabularyAvg = coachingItems.length
      ? Math.round(coachingItems.reduce((s, c) => s + c.vocabularyScore, 0) / coachingItems.length)
      : 0;
    const fluencyAvg = coachingItems.length
      ? Math.round(coachingItems.reduce((s, c) => s + c.fluencyScore, 0) / coachingItems.length)
      : 0;
    const grammarCorrections = coachingItems.flatMap((c) => c.grammarCorrections || []).slice(0, 12);
    const vocabularyUpgrades = coachingItems.flatMap((c) => c.vocabularyUpgrades || []).slice(0, 10);
    const answerMistakes = coachingItems.flatMap((c) => c.answerMistakes || []).slice(0, 10);

    return {
      avgScore,
      passProbability,
      readiness: {
        overall: Math.round(readinessTotals.overall / count),
        technical: Math.round(readinessTotals.technical / count),
        behavioral: Math.round(readinessTotals.behavioral / count),
        communication: Math.round(readinessTotals.communication / count),
        roleFit: Math.round(readinessTotals.roleFit / count),
      },
      personality: {
        ownership,
        collaboration,
        composure,
        problemSolvingStyle: lastPersonality?.problemSolvingStyle || "Teramati dari jawaban teknis & kasus",
        communicationStyle: lastPersonality?.communicationStyle || "Terstruktur",
        traits: Array.from(traitSet).slice(0, 6),
        summary:
          lastPersonality?.personalitySummary ||
          "Penilaian kepribadian kerja dirangkum dari struktur berpikir, kepemilikan masalah, dan kejelasan komunikasi selama simulasi.",
      },
      voiceStats: { avgWpm, totalFillers, totalLongPauses, totalSeconds },
      languageCoaching: {
        grammarAvg,
        vocabularyAvg,
        fluencyAvg,
        hasData: coachingItems.length > 0,
        grammarCorrections,
        vocabularyUpgrades,
        answerMistakes,
      },
    };
  }, [evaluationsHistory]);

  const verdictInfo = useMemo(() => {
    const p = sessionSummary.passProbability;
    if (p >= 75) {
      return {
        badge: "LOLOS SIMULASI",
        title: "Siap Maju ke Interview Asli",
        tone: "bg-emerald-50 border-emerald-200 text-emerald-900",
        pill: "bg-emerald-600 text-white",
        desc: "Jawabanmu konsisten relevan dengan role, terstruktur, dan menunjukkan sinyal kompetensi serta kepribadian kerja yang kuat.",
      };
    }
    if (p >= 58) {
      return {
        badge: "BERPELUANG LOLOS (BORDERLINE)",
        title: "Cukup Baik, Tingkatkan Ketajaman Dampak",
        tone: "bg-amber-50 border-amber-200 text-amber-950",
        pill: "bg-amber-600 text-white",
        desc: "Fondasimu sudah terlihat, namun beberapa jawaban masih perlu metrik hasil konkret atau pendalaman teknis sesuai JD.",
      };
    }
    return {
      badge: "BELUM LOLOS (PERLU LATIHAN)",
      title: "Perlu Latihan Ulang Sebelum Interview Nyata",
      tone: "bg-rose-50 border-rose-200 text-rose-950",
      pill: "bg-rose-600 text-white",
      desc: "Fokus perbaiki struktur STAR, lengkapi konsep inti yang diminta job description, dan latih penyampaian yang lebih tenang.",
    };
  }, [sessionSummary.passProbability]);

  const radarData = useMemo(
    () => [
      { metric: "Teknis", score: sessionSummary.readiness.technical },
      { metric: "Kepribadian", score: sessionSummary.personality.ownership },
      { metric: "Komunikasi", score: sessionSummary.readiness.communication },
      { metric: "Kesesuaian JD", score: sessionSummary.readiness.roleFit },
      { metric: "Ketenangan", score: sessionSummary.personality.composure },
    ],
    [sessionSummary]
  );

  const handleCopyReport = async () => {
    const lines = [
      `=== HASIL SIMULASI INTERVIEW AI (satsetCV) ===`,
      `Posisi: ${role} (${level})${companyName.trim() ? ` @ ${companyName.trim()}` : ""}`,
      `Status Simulasi: ${verdictInfo.badge} (${sessionSummary.passProbability}% estimasi peluang)`,
      `Skor Rata-rata: ${sessionSummary.avgScore}/100`,
      ``,
      `Kompetensi:`,
      `- Teknis: ${sessionSummary.readiness.technical}/100`,
      `- Kepribadian & STAR: ${sessionSummary.readiness.behavioral}/100`,
      `- Komunikasi: ${sessionSummary.readiness.communication}/100`,
      `- Kesesuaian Role/JD: ${sessionSummary.readiness.roleFit}/100`,
      ``,
      `Profil Kepribadian Kerja:`,
      `- Problem-Solving: ${sessionSummary.personality.problemSolvingStyle}`,
      `- Komunikasi: ${sessionSummary.personality.communicationStyle}`,
      `- Ownership: ${sessionSummary.personality.ownership}/100 | Kolaborasi: ${sessionSummary.personality.collaboration}/100 | Ketenangan: ${sessionSummary.personality.composure}/100`,
      `- Ringkasan: ${sessionSummary.personality.summary}`,
      ...(sessionSummary.languageCoaching.hasData
        ? [
          ``,
          `Language & Grammar Coaching:`,
          `- Grammar: ${sessionSummary.languageCoaching.grammarAvg}/100 | Vocabulary: ${sessionSummary.languageCoaching.vocabularyAvg}/100 | Fluency: ${sessionSummary.languageCoaching.fluencyAvg}/100`,
          ...sessionSummary.languageCoaching.grammarCorrections.map(
            (g) => `  * "${g.original}" -> "${g.corrected}" (${g.explanation})`
          ),
          ...sessionSummary.languageCoaching.vocabularyUpgrades.map(
            (v) => `  * "${v.casualPhrase}" -> "${v.professionalPhrase}"`
          ),
        ]
        : []),
      ``,
      `Ringkasan Per Pertanyaan:`,
      ...evaluationsHistory.map(
        (item, i) =>
          `Q${i + 1} (${item.evaluation.score}/100): ${item.question.question}\n  Saran utama: ${item.evaluation.improvements[0] || "-"}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Laporan hasil interview disalin ke clipboard!");
    } catch {
      toast.error("Gagal menyalin laporan.");
    }
  };

  return (
    <div className="min-h-screen bg-paper flex flex-col justify-between">
      {step !== "interviewing" && <Header />}

      {step === "interviewing" && isPaused && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Wawancara dijeda"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/90 p-6"
        >
          <div className="w-full max-w-sm rounded-2xl bg-paper-raised p-6 text-center shadow-xl">
            <h2 className="font-serif text-xl font-bold text-ink">Wawancara dijeda</h2>
            <p className="mt-2 text-sm text-ink-soft">
              Kamu keluar dari layar wawancara. Lanjutkan untuk kembali ke layar penuh.
            </p>
            <button
              type="button"
              autoFocus
              onClick={resumeSession}
              className="mt-5 w-full rounded-full bg-forest px-5 py-2.5 text-sm font-bold text-white"
            >
              Lanjutkan wawancara
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
        {/* Breadcrumb & Actions */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-ink-soft">
            <Link to="/dashboard" className="hover:text-forest">
              Dashboard
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-semibold text-ink">AI Voice Interview Simulator</span>
          </div>

          {step !== "setup" && (
            <div className="flex items-center gap-3">
              {step === "interviewing" && (
                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${cameraEnabled
                    ? "border-forest bg-forest-tint text-forest"
                    : "border-line bg-paper-raised text-ink-soft hover:border-forest"
                    }`}
                >
                  {cameraEnabled ? (
                    <Video className="h-3.5 w-3.5" />
                  ) : (
                    <VideoOff className="h-3.5 w-3.5" />
                  )}
                  <span>{cameraEnabled ? "Kamera Aktif (Lokal)" : "Kamera Preview"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (confirm("Keluar dari sesi wawancara saat ini? Progress akan direset.")) {
                    discardSessionRecordings();
                    stopSpeechOutput();
                    stopCamera();
                    setQuestions([]);
                    setActiveQuestion(null);
                    setCurrentEvaluation(null);
                    setEvaluationsHistory([]);
                    setUserAnswer("");
                    setCurrentIndex(0);
                    setIsFollowUp(false);
                    setFollowUpDepth(0);
                    setStep("setup");
                  }
                }}
                className="flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-rose-600"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Mulai Ulang Sesi</span>
              </button>
            </div>
          )}
        </div>

        {sessionError && (
          <div
            className="mb-5 rounded-xl border border-rust/30 bg-rust-tint px-4 py-3 text-sm text-rust"
            role="alert"
          >
            {sessionError}
          </div>
        )}

        {/* STEP 1: SETUP SCREEN */}
        {step === "setup" && (
          <div className="rounded-2xl border border-line bg-paper-raised p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="max-w-2xl">
                <div className="inline-flex items-center gap-2 rounded-full bg-forest-tint px-3 py-1 text-xs font-bold text-forest">
                  <Radio className="h-3.5 w-3.5" />
                  <span>AI Voice Interview Studio · Seperti Micro1</span>
                </div>
                <h1 className="mt-3 font-serif text-3xl font-bold text-ink">
                  Simulasi Interview Suara &amp; Evaluasi Kepribadian
                </h1>
                <p className="mt-2 text-sm text-ink-soft leading-relaxed">
                  Masukkan perusahaan dan job description targetmu. AI interviewer akan bertanya
                  langsung dengan suara, merekam jawabanmu, lalu menilai kelayakan lolos,
                  kemampuan teknis, komunikasi, dan profil kepribadian kerjamu.
                </p>
              </div>

              {/* Pre-flight Mic & Audio Check */}
              <div className="shrink-0 rounded-xl border border-line bg-paper p-3.5 md:w-72">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">Cek Audio &amp; Mikrofon</span>
                  <button
                    type="button"
                    onClick={() => void handleTestHardware()}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${isTestingHardware
                      ? "bg-rose-600 text-white"
                      : "bg-forest text-white hover:bg-forest-dark"
                      }`}
                  >
                    {isTestingHardware ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        <span>Stop Uji</span>
                      </>
                    ) : (
                      <>
                        <VolumeIcon className="h-3.5 w-3.5" />
                        <span>Uji Suara &amp; Mic</span>
                      </>
                    )}
                  </button>
                </div>
                {isTestingHardware && (
                  <div className="mt-2.5 space-y-1">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-75"
                        style={{ width: `${Math.max(8, micTestLevel)}%` }}
                      />
                    </div>
                  </div>
                )}
                <p className="mt-2 text-[11px] leading-snug text-ink-soft">
                  {hardwareStatus ||
                    "Pastikan speaker aktif dan izin mikrofon diberikan sebelum mulai."}
                </p>
              </div>
            </div>

            {/* Quick-fill from Saved Jobs or Applications */}
            {(savedJobs.length > 0 || savedApps.length > 0) && (
              <div className="mt-6 rounded-xl border border-forest/15 bg-forest-tint/25 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-forest mb-2">
                  Isi Cepat dari Lowongan Tersimpan / Tracker Kamu
                </p>
                <div className="flex flex-wrap gap-2">
                  {savedJobs.map((job) => (
                    <button
                      key={`saved-${job.id}`}
                      type="button"
                      onClick={() => {
                        setRole(job.title);
                        setCompanyName(job.company);
                        setCustomJobDesc(
                          `Posisi: ${job.title} di ${job.company}\nSkills: ${job.skills.join(", ")}\n\n${job.description}`
                        );
                        toast.success(`Diisi dari lowongan ${job.title}`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper-raised px-2.5 py-1.5 text-xs font-medium text-ink hover:border-forest hover:text-forest transition-colors"
                    >
                      <Briefcase className="h-3 w-3 text-forest" />
                      <span className="truncate max-w-44">
                        {job.title} · {job.company}
                      </span>
                    </button>
                  ))}
                  {savedApps.map((app) => (
                    <button
                      key={`app-${app.id}`}
                      type="button"
                      onClick={() => {
                        if (app.position) setRole(app.position);
                        if (app.company) setCompanyName(app.company);
                        if (app.jobDescription) setCustomJobDesc(app.jobDescription);
                        toast.success(`Diisi dari lamaran ${app.company || app.position}`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper-raised px-2.5 py-1.5 text-xs font-medium text-ink hover:border-forest hover:text-forest transition-colors"
                    >
                      <Building2 className="h-3 w-3 text-forest" />
                      <span className="truncate max-w-44">
                        {app.position || "Posisi"} · {app.company || "Perusahaan"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleStartSession} className="mt-7 grid gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5 uppercase tracking-wider">
                    Perusahaan Target
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    placeholder="Contoh: GoTo, Traveloka, Bank Jago, Micro1, Shopee"
                    className="w-full rounded-lg border border-line bg-paper px-3.5 py-2.5 text-sm text-ink outline-none focus:border-forest"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5 uppercase tracking-wider">
                    Posisi / Role Target
                  </label>
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="Contoh: Senior Frontend Engineer, Backend Go/Node, Product Manager"
                    className="w-full rounded-lg border border-line bg-paper px-3.5 py-2.5 text-sm text-ink outline-none focus:border-forest"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5 uppercase tracking-wider">
                      Seniority Level
                    </label>
                    <select
                      value={level}
                      onChange={(e) => setLevel(e.target.value)}
                      className="w-full rounded-lg border border-line bg-paper px-3 py-2.5 text-sm text-ink outline-none focus:border-forest"
                    >
                      <option value="Junior">Junior (0 - 2 thn)</option>
                      <option value="Mid-Level">Mid-Level (2 - 5 thn)</option>
                      <option value="Senior">Senior (5+ thn)</option>
                      <option value="Lead / Principal">Lead / Principal</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                      <Languages className="h-3.5 w-3.5" />
                      Bahasa
                    </label>
                    <select
                      value={language}
                      onChange={(event) => setLanguage(event.target.value as "id" | "en")}
                      className="w-full rounded-lg border border-line bg-paper px-3 py-2.5 text-sm text-ink outline-none focus:border-forest"
                    >
                      <option value="id">Bahasa Indonesia</option>
                      <option value="en">English (Full Grammar &amp; Phrasing Coach)</option>
                    </select>
                  </div>
                </div>

                {language === "en" && (
                  <div className="rounded-lg border border-forest/20 bg-forest-tint/35 px-3 py-2 text-[11px] text-forest">
                    <b>English Coach Aktif:</b> Setiap jawaban akan dicek grammar-nya, diberikan pilihan kata yang lebih profesional, daftar kesalahan jawaban, dan versi fluent dari jawabanmu sendiri.
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5 uppercase tracking-wider">
                    Fokus Wawancara
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: "mixed", label: "Campuran (Tech + Kepribadian)" },
                      { id: "technical", label: "Deep Technical & Case" },
                      { id: "system_design", label: "System Design & Trade-off" },
                      { id: "behavioral", label: "Behavioral & Kepribadian" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setInterviewType(
                            t.id as "technical" | "behavioral" | "system_design" | "mixed"
                          )
                        }
                        className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all ${interviewType === t.id
                          ? "border-forest bg-forest-tint/60 text-forest font-bold shadow-sm"
                          : "border-line bg-paper text-ink-soft hover:border-line-dark"
                          }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5 uppercase tracking-wider">
                    Batas Giliran Interview
                  </label>
                  <div className="flex items-center gap-3">
                    {[3, 5, 7].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setQuestionCount(cnt)}
                        className={`flex-1 rounded-lg border py-2 text-center text-xs font-bold transition-all ${questionCount === cnt
                          ? "border-forest bg-forest text-white shadow-sm"
                          : "border-line bg-paper text-ink hover:bg-paper-raised"
                          }`}
                      >
                        {cnt} Giliran
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5 uppercase tracking-wider">
                    Job Description / Persyaratan Lowongan (Disarankan)
                  </label>
                  <textarea
                    rows={6}
                    value={customJobDesc}
                    onChange={(e) => setCustomJobDesc(e.target.value)}
                    placeholder="Tempel job description lengkap di sini agar pertanyaan, follow-up, dan penilaian kecocokan AI spesifik dengan lowongan yang kamu lamar..."
                    className="w-full rounded-lg border border-line bg-paper p-3 text-xs text-ink outline-none focus:border-forest leading-relaxed"
                  />
                </div>

                <div className="space-y-2.5 rounded-xl border border-forest/20 bg-forest-tint/30 p-3.5">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={voiceMode}
                      onChange={(event) => setVoiceMode(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[var(--color-forest)]"
                    />
                    <span>
                      <span className="block text-sm font-semibold text-ink">
                        Mode Interview Suara Penuh (AI Bicara &amp; Mic Aktif)
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-soft">
                        AI membacakan pertanyaan lalu mikrofon otomatis mendengarkan jawabanmu.
                      </span>
                    </span>
                  </label>

                  {voiceMode && (
                    <div className="space-y-2 border-t border-forest/15 pt-2.5 pl-7">
                      <label
                        className={`flex items-start gap-2.5 ${audioRecordingSupported ? "cursor-pointer" : "opacity-60"
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={recordAudioLocally}
                          disabled={!audioRecordingSupported}
                          onChange={(event) => setRecordAudioLocally(event.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-forest)]"
                        />
                        <span className="text-xs text-ink">
                          <span className="font-semibold">
                            Rekam suara jawaban &amp; analisis tempo/filler/jeda
                          </span>
                          <span className="block text-[11px] text-ink-soft">
                            Rekaman dikirim ke Google Gemini supaya transkripnya lebih akurat. Bisa diputar ulang.
                          </span>
                        </span>
                      </label>

                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={autoSubmitOnSilence}
                          onChange={(event) => setAutoSubmitOnSilence(event.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-forest)]"
                        />
                        <span className="text-xs text-ink">
                          <span className="font-semibold">
                            Auto-kirim hands-free setelah jeda bicara
                          </span>
                          <span className="block text-[11px] text-ink-soft">
                            Jeda 4,5 detik memicu hitungan mundur 3 detik (bisa dibatalkan kapan saja).
                          </span>
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <div className="md:col-span-2 flex flex-col gap-3 border-t border-line pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-ink-soft">
                    <span className="flex items-center gap-1">
                      {voiceMode ? (
                        <Mic className="h-4 w-4 text-forest" />
                      ) : (
                        <MessageSquare className="h-4 w-4 text-forest" />
                      )}
                      {voiceMode ? "Interviewer Suara + Rekaman" : "Interviewer Teks"}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <UserCheck className="h-4 w-4 text-forest" />
                      Skor Lolos &amp; Kepribadian
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Sparkles className="h-4 w-4 text-amber" />
                      Evaluasi STAR &amp; Teknis
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex items-center gap-2 rounded-xl bg-forest px-6 py-3 text-sm font-bold text-white shadow-md transition-all hover:bg-forest-dark hover:shadow-lg disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-r-transparent" />
                        <span>Menyiapkan Interviewer AI...</span>
                      </>
                    ) : (
                      <>
                        <BrainCircuit className="h-4 w-4" />
                        <span>Mulai Interview Sekarang</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* STEP 2: LIVE MICRO1-STYLE INTERVIEW ROOM */}
        {step === "interviewing" && activeQuestion && (
          <div className="space-y-5">
            {/* Top Progress Bar */}
            <div className="rounded-xl border border-line bg-paper-raised p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest text-xs font-bold text-white">
                  {currentIndex + 1}/{questionCount}
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-ink">
                      {isFollowUp
                        ? `Pendalaman Jawaban · Giliran ${currentIndex + 1}`
                        : `Pertanyaan ${currentIndex + 1} dari ${questionCount}`}
                    </span>
                    <span className="rounded-full bg-forest-tint px-2 py-0.5 text-[10px] font-bold uppercase text-forest">
                      {activeQuestion.category.replace("_", " ")}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-soft">
                    {role}
                    {companyName.trim() ? ` · ${companyName.trim()}` : ""} • Topik:{" "}
                    {activeQuestion.targetSkillOrTopic}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {voiceMode && speechOutputSupported && (
                  <div className="flex items-center gap-1 rounded-lg border border-line bg-paper p-0.5 text-[11px] font-semibold">
                    {[0.9, 1.0, 1.1].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setSpeechRate(rate)}
                        className={`rounded-md px-2 py-1 transition-colors ${speechRate === rate
                          ? "bg-forest text-white"
                          : "text-ink-soft hover:text-ink"
                          }`}
                      >
                        {rate.toFixed(1)}x
                      </button>
                    ))}
                  </div>
                )}
                <div className="hidden sm:flex items-center gap-2">
                  <div className="w-28 h-2 rounded-full bg-paper overflow-hidden border border-line">
                    <div
                      className="h-full bg-forest transition-all duration-300"
                      style={{ width: `${((currentIndex + 1) / questionCount) * 100}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-bold text-forest">
                    {Math.round(((currentIndex + 1) / questionCount) * 100)}%
                  </span>
                </div>
              </div>
            </div>

            {/* AI Interviewer Studio Card */}
            <div className="relative overflow-hidden rounded-2xl border border-[#234339] bg-gradient-to-br from-[#132620] via-[#19352c] to-[#17213a] p-6 text-white shadow-lg">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-4 flex-1">
                  {/* Animated AI Voice Orb */}
                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                    {isSpeaking && (
                      <>
                        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/25" />
                        <span className="absolute -inset-1.5 animate-pulse rounded-full border border-emerald-400/40" />
                      </>
                    )}
                    <div
                      className={`relative flex h-14 w-14 items-center justify-center rounded-full border transition-all ${isSpeaking
                        ? "border-emerald-300 bg-emerald-500/30 shadow-[0_0_24px_rgba(52,211,153,0.45)]"
                        : "border-white/20 bg-white/10"
                        }`}
                    >
                      <BrainCircuit className="h-6 w-6 text-emerald-200" />
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold tracking-wide text-emerald-200">
                        AI Interviewer
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${isSpeaking
                          ? "bg-emerald-400/20 text-emerald-200"
                          : isRecording
                            ? "bg-rose-500/25 text-rose-200"
                            : evaluating
                              ? "bg-amber-400/25 text-amber-200"
                              : "bg-white/10 text-white/80"
                          }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${isSpeaking
                            ? "bg-emerald-300 animate-pulse"
                            : isRecording
                              ? "bg-rose-400 animate-pulse"
                              : "bg-white/60"
                            }`}
                        />
                        {isSpeaking
                          ? "Sedang Bertanya (Suara)..."
                          : isRecording
                            ? "Mendengarkan Jawabanmu..."
                            : evaluating
                              ? "Menganalisis Jawaban..."
                              : "Menunggu Respons"}
                      </span>
                    </div>

                    {showQuestionText ? (
                      <>
                        <h2 className="font-serif text-lg sm:text-xl font-semibold leading-relaxed text-white">
                          &ldquo;{activeQuestion.question}&rdquo;
                        </h2>
                        {activeQuestion.context && (
                          <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/80">
                            <span className="font-semibold text-emerald-200">Konteks: </span>
                            {activeQuestion.context}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-emerald-100/90 italic">
                        Mode Audio Fokus aktif — dengarkan pertanyaan dengan suaramu. Klik tombol mata untuk menampilkan teks.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {speechOutputSupported && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isSpeaking) {
                              stopSpeechOutput();
                            } else {
                              speakText(activeQuestion.question);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors"
                        >
                          {isSpeaking ? (
                            <>
                              <VolumeX className="h-3.5 w-3.5" />
                              <span>Hentikan Suara</span>
                            </>
                          ) : (
                            <>
                              <VolumeIcon className="h-3.5 w-3.5" />
                              <span>Putar Ulang Pertanyaan</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowQuestionText((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/15 transition-colors"
                      >
                        {showQuestionText ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Sembunyikan Teks</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Tampilkan Teks</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Optional local webcam PiP preview */}
                {cameraEnabled && (
                  <div className="shrink-0 overflow-hidden rounded-xl border border-white/20 bg-black/40 w-36 h-24 sm:w-40 sm:h-28">
                    <video
                      ref={videoPreviewRef}
                      autoPlay
                      muted
                      playsInline
                      className="h-full w-full object-cover scale-x-[-1]"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Answer Recording & Input Console */}
            {!currentEvaluation && (
              <div className="rounded-2xl border border-line bg-paper-raised p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-ink">
                      {voiceMode ? "Studio Jawaban Suara" : "Jawaban Teks"}
                    </span>
                    <p className="mt-0.5 text-[11px] text-ink-soft">
                      {voiceMode
                        ? isRecording
                          ? "Bicara dengan jelas. Rekaman audio & transkrip berjalan bersamaan."
                          : "Klik Mulai Bicara jika ingin merekam suara atau tambah jawaban."
                        : "Ketik jawabanmu dengan struktur STAR (Situation, Task, Action, Result)."}
                    </p>
                  </div>

                  {voiceMode && (
                    <div className="flex flex-wrap items-center gap-2">
                      {(userAnswer.trim() || recordingUrl) && !isRecording && (
                        <button
                          type="button"
                          onClick={resetSpokenAnswer}
                          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink-soft hover:border-forest hover:text-forest transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Rekam Ulang</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleToggleRecording()}
                        disabled={
                          isSpeaking ||
                          isStartingRecording ||
                          isFinalizingRecording ||
                          evaluating
                        }
                        className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold shadow-sm transition-all ${isRecording
                          ? "bg-rose-600 text-white hover:bg-rose-700"
                          : "bg-forest text-white hover:bg-forest-dark"
                          } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        {isRecording ? (
                          <>
                            <MicOff className="h-4 w-4" />
                            <span>Stop Rekam ({formatDuration(recordingElapsedSeconds)})</span>
                          </>
                        ) : (
                          <>
                            <Mic className="h-4 w-4" />
                            <span>
                              {userAnswer.trim() || recordingUrl
                                ? "Rekam Lagi"
                                : "Mulai Bicara"}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Waveform & Status Bar */}
                {voiceMode && (
                  <div className="rounded-xl border border-line bg-paper p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        {isRecording ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-rose-700">
                            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-600" />
                            REC · {formatDuration(recordingElapsedSeconds)}
                          </span>
                        ) : isFinalizingRecording ? (
                          <span className="text-xs font-semibold text-forest">
                            Menyimpan rekaman audio...
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-ink-soft">
                            {recordingUrl
                              ? `Audio terekam (${formatDuration(Math.ceil(recordedDurationMs / 1000))})`
                              : "Siap merekam jawabanmu"}
                          </span>
                        )}
                      </div>

                      {/* Real-time Frequency Waveform */}
                      <div
                        className="flex h-8 items-center gap-1"
                        aria-hidden="true"
                      >
                        {waveformBars.map((height, idx) => (
                          <span
                            key={idx}
                            className={`w-1 rounded-full transition-all duration-75 ${isRecording ? "bg-forest" : "bg-line"
                              }`}
                            style={{ height: `${isRecording ? height : 18}%` }}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Auto-submit countdown notice */}
                    {autoSubmitCountdown !== null && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                        <span className="font-semibold">
                          Jeda bicara terdeteksi — mengirim otomatis dalam {autoSubmitCountdown} detik...
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            clearAnswerSilenceTimer();
                            toast("Auto-kirim dibatalkan. Lanjutkan bicara atau klik Kirim Jawaban.");
                          }}
                          className="rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 border border-amber-300 hover:bg-amber-100"
                        >
                          Batalkan
                        </button>
                      </div>
                    )}

                    {/* Editable Transcript Box */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px] text-ink-soft">
                        <span>
                          Transkrip sementara {!isRecording && "(versi akurat muncul setelah dinilai)"}
                        </span>
                        <span>
                          {userAnswer.trim().split(/\s+/).filter(Boolean).length} kata
                        </span>
                      </div>
                      <textarea
                        rows={4}
                        value={userAnswer}
                        onChange={(e) => {
                          transcriptEditedRef.current = true;
                          speechAnswerRef.current = e.target.value;
                          setUserAnswer(e.target.value);
                          clearAnswerSilenceTimer();
                        }}
                        placeholder={
                          speechSupported
                            ? "Suaramu akan muncul otomatis di sini saat berbicara (atau ketik untuk melengkapi)..."
                            : "Browser ini tidak mendukung transkrip otomatis; bicaralah dan rekaman audio tetap dikirim ke AI untuk ditranskrip & dinilai, atau ketik di sini."
                        }
                        className="w-full rounded-lg border border-line bg-paper-raised p-3 text-sm text-ink outline-none focus:border-forest leading-relaxed"
                      />
                    </div>

                    {/* Local audio playback before submitting */}
                    {recordingUrl && !isRecording && (
                      <div className="rounded-lg border border-line bg-paper-raised p-3">
                        <p className="mb-1.5 text-xs font-semibold text-ink">
                          Putar Ulang Rekaman Jawabanmu
                        </p>
                        <audio controls src={recordingUrl} className="w-full h-9" />
                      </div>
                    )}
                  </div>
                )}

                {!voiceMode && (
                  <div className="relative">
                    <textarea
                      rows={6}
                      value={userAnswer}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      placeholder="Uraikan jawaban Anda secara terstruktur. Gunakan metode STAR (Situation, Task, Action, Result) dan sebutkan teknologi/metrik yang relevan..."
                      className="w-full rounded-xl border border-line bg-paper p-4 text-sm text-ink outline-none focus:border-forest transition-colors leading-relaxed"
                    />
                    <div className="mt-1 flex items-center justify-between text-[11px] text-ink-soft">
                      <span>{userAnswer.trim().split(/\s+/).filter(Boolean).length} kata</span>
                      <span>Tips: Minimal 40-70 kata agar evaluasi AI tajam</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceMode) {
                        discardCurrentRecording();
                        stopSpeechOutput();
                        setVoiceMode(false);
                      } else {
                        setVoiceMode(true);
                      }
                    }}
                    className="text-xs font-medium text-ink-soft underline underline-offset-2 hover:text-forest"
                  >
                    {voiceMode ? "Ganti ke mode teks saja" : "Aktifkan mode wawancara suara"}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSubmitAnswer()}
                    disabled={
                      evaluating ||
                      isStartingRecording ||
                      isFinalizingRecording ||
                      (!userAnswer.trim() && !isRecording && !recordingUrl)
                    }
                    className="flex items-center gap-2 rounded-xl bg-forest px-6 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-forest-dark hover:shadow disabled:opacity-50 cursor-pointer"
                  >
                    {evaluating ? (
                      <>
                        <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-r-transparent" />
                        <span>AI Sedang Menilai Jawaban...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>{isRecording ? "Selesai & Nilai Jawaban" : "Kirim & Nilai Jawaban"}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Real-Time Evaluation Result Card */}
            {currentEvaluation && (
              <div className="rounded-2xl border-2 border-forest/30 bg-paper-raised p-6 shadow-md space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-forest text-white font-serif text-xl font-bold shadow-sm">
                      {currentEvaluation.score}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-lg font-bold text-ink">
                          Evaluasi Jawaban AI
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${currentEvaluation.score >= 80
                            ? "bg-emerald-100 text-emerald-800"
                            : currentEvaluation.score >= 60
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                            }`}
                        >
                          {currentEvaluation.score >= 80
                            ? "Sangat Kuat"
                            : currentEvaluation.score >= 60
                              ? "Cukup Baik"
                              : "Perlu Peningkatan"}
                        </span>
                      </div>
                      <p className="text-xs text-ink-soft">
                        Skor jawaban &amp; penyampaian untuk giliran ini.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleContinueInterview}
                    className="flex items-center justify-center gap-2 rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-forest-dark cursor-pointer"
                  >
                    <span>
                      {currentEvaluation.nextQuestion
                        ? currentEvaluation.nextTurnType === "probe"
                          ? "Lanjut Jawab Pendalaman"
                          : "Lanjut Pertanyaan Berikutnya"
                        : "Lihat Hasil Akhir & Kelulusan"}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                {currentEvaluation.interviewerResponse && (
                  <div className="flex items-start justify-between gap-3 rounded-xl border border-forest/20 bg-forest-tint/40 p-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-forest">
                        Tanggapan Pewawancara AI
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-ink">
                        {currentEvaluation.interviewerResponse}
                      </p>
                    </div>
                    {speechOutputSupported && (
                      <button
                        type="button"
                        onClick={() => speakText(currentEvaluation.interviewerResponse || "")}
                        aria-label="Dengarkan respons pewawancara"
                        className="rounded-full p-2 text-forest hover:bg-white"
                      >
                        <VolumeIcon className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}

                {/* Audio playback + Voice delivery metrics */}
                {(recordingUrl || deliveryMetrics) && (
                  <div className="grid gap-4 md:grid-cols-2">
                    {recordingUrl && (
                      <div className="rounded-xl border border-line bg-paper p-3.5">
                        <p className="mb-2 text-xs font-semibold text-ink">
                          Rekaman Jawabanmu · {formatDuration(Math.ceil(recordedDurationMs / 1000))}
                        </p>
                        <audio controls src={recordingUrl} className="w-full h-9" />
                      </div>
                    )}
                    {deliveryMetrics && (
                      <div className="rounded-xl border border-line bg-paper p-3.5 text-xs text-ink-soft">
                        <p className="font-bold text-ink flex items-center gap-1.5">
                          <Activity className="h-3.5 w-3.5 text-forest" />
                          Analisis Penyampaian Suara
                        </p>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <span>Durasi: <b>{deliveryMetrics.durationSeconds} dtk</b></span>
                          <span>Tempo: <b>{deliveryMetrics.wordsPerMinute ?? "—"} kata/mnt</b></span>
                          <span>Kata pengisi: <b>{deliveryMetrics.fillerWords}</b></span>
                          <span>Jeda &gt;0,6 dtk: <b>{deliveryMetrics.longPauses ?? "—"}</b></span>
                        </div>
                        {deliveryWarning && (
                          <p className="mt-1.5 text-[11px] text-amber-800">{deliveryWarning}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Personality snapshot for this turn */}
                {currentEvaluation.personalityProfile && (
                  <div className="rounded-xl border border-line bg-paper p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-ink flex items-center gap-1.5">
                        <UserCheck className="h-3.5 w-3.5 text-forest" />
                        Sinyal Kepribadian &amp; Gaya Kerja Teramati
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {currentEvaluation.personalityProfile.observedTraits.map((trait, i) => (
                          <span
                            key={i}
                            className="rounded-full bg-forest-tint px-2.5 py-0.5 text-[11px] font-semibold text-forest"
                          >
                            {trait}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-ink-soft">
                      {currentEvaluation.personalityProfile.personalitySummary}
                    </p>
                  </div>
                )}

                {/* Language, Grammar & Answer Correction Coach */}
                {currentEvaluation.languageCoaching && (
                  <div className="rounded-xl border border-forest/25 bg-forest-tint/20 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-forest flex items-center gap-1.5">
                          <Languages className="h-4 w-4" />
                          <span>
                            {language === "en"
                              ? "English Grammar, Word Choice & Answer Coach"
                              : "Pelatih Bahasa, Pilihan Kata & Perbaikan Jawaban"}
                          </span>
                        </h4>
                        <p className="mt-0.5 text-[11px] text-ink-soft">
                          Koreksi kalimat, pilihan kata yang lebih profesional, kesalahan isi, dan versi fluent dari jawabanmu.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="rounded-lg border border-line bg-paper-raised px-2.5 py-1 text-ink">
                          Grammar: <span className="text-forest">{currentEvaluation.languageCoaching.grammarScore}</span>
                        </span>
                        <span className="rounded-lg border border-line bg-paper-raised px-2.5 py-1 text-ink">
                          Vocab: <span className="text-forest">{currentEvaluation.languageCoaching.vocabularyScore}</span>
                        </span>
                        <span className="rounded-lg border border-line bg-paper-raised px-2.5 py-1 text-ink">
                          Fluency: <span className="text-forest">{currentEvaluation.languageCoaching.fluencyScore}</span>
                        </span>
                      </div>
                    </div>

                    {/* Grammar Corrections */}
                    {currentEvaluation.languageCoaching.grammarCorrections.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-ink">
                          Perbaikan Grammar &amp; Struktur Kalimat
                        </p>
                        <div className="grid gap-2">
                          {currentEvaluation.languageCoaching.grammarCorrections.map((item, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-line bg-paper-raised p-3 text-xs space-y-1"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded bg-rose-50 px-2 py-0.5 text-rose-800 line-through">
                                  {item.original}
                                </span>
                                <span className="text-ink-soft">→</span>
                                <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                                  {item.corrected}
                                </span>
                              </div>
                              <p className="text-[11px] text-ink-soft">{item.explanation}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Vocabulary / Word Choice Upgrades */}
                    {currentEvaluation.languageCoaching.vocabularyUpgrades.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-ink">
                          Pilihan Kata &amp; Frasa Lebih Profesional
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {currentEvaluation.languageCoaching.vocabularyUpgrades.map((item, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-line bg-paper-raised p-3 text-xs space-y-1"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-ink-soft">&ldquo;{item.casualPhrase}&rdquo;</span>
                                <span className="text-ink-soft">→</span>
                                <span className="font-bold text-forest">
                                  &ldquo;{item.professionalPhrase}&rdquo;
                                </span>
                              </div>
                              <p className="text-[11px] text-ink-soft">{item.contextTip}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Mistakes & What You Should Have Said */}
                    {currentEvaluation.languageCoaching.answerMistakes.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-ink">
                          Kesalahan Jawaban &amp; Seharusnya Jawab Apa
                        </p>
                        <div className="grid gap-2">
                          {currentEvaluation.languageCoaching.answerMistakes.map((item, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs space-y-1"
                            >
                              <p className="font-semibold text-amber-950">
                                <span className="text-rose-700">Kurang tepat:</span> {item.mistake}
                              </p>
                              <p className="text-emerald-950">
                                <span className="font-semibold text-emerald-700">Seharusnya:</span>{" "}
                                {item.betterApproach}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Polished Rewrite of User's Own Answer + Audio */}
                    {currentEvaluation.languageCoaching.polishedUserAnswer && (
                      <div className="rounded-lg border border-forest/30 bg-paper-raised p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-forest flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5" />
                            Versi Sempurna dari Jawabanmu (Siap Diucapkan)
                          </span>
                          {speechOutputSupported && (
                            <button
                              type="button"
                              onClick={() =>
                                speakText(
                                  currentEvaluation.languageCoaching?.polishedUserAnswer || ""
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest-tint/40 px-3 py-1 text-[11px] font-semibold text-forest hover:bg-forest-tint"
                            >
                              <VolumeIcon className="h-3.5 w-3.5" />
                              <span>Dengarkan Contoh Pengucapan</span>
                            </button>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-ink">
                          &ldquo;{currentEvaluation.languageCoaching.polishedUserAnswer}&rdquo;
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* STAR Rubric Breakdown */}
                <div>
                  <h4 className="text-xs font-bold text-ink uppercase tracking-wider mb-2">
                    Checklist Metode STAR
                  </h4>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { key: "situation", label: "Situation (S)", data: currentEvaluation.starRubric.situation },
                      { key: "task", label: "Task (T)", data: currentEvaluation.starRubric.task },
                      { key: "action", label: "Action (A)", data: currentEvaluation.starRubric.action },
                      { key: "result", label: "Result (R)", data: currentEvaluation.starRubric.result },
                    ].map((s) => (
                      <div
                        key={s.key}
                        className={`rounded-lg border p-3 ${s.data.present
                          ? "border-emerald-200 bg-emerald-50/40 text-emerald-950"
                          : "border-amber-200 bg-amber-50/40 text-amber-950"
                          }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-xs">
                          {s.data.present ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          <span>{s.label}</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
                          {s.data.note}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Keywords */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-line bg-paper p-4">
                    <span className="text-xs font-bold text-ink flex items-center gap-1.5 mb-2">
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Konsep / Keywords yang Berhasil Disebutkan:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {currentEvaluation.matchedKeywords.length > 0 ? (
                        currentEvaluation.matchedKeywords.map((kw, i) => (
                          <span
                            key={i}
                            className="rounded bg-emerald-100/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"
                          >
                            {kw}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-ink-soft italic">
                          Belum ada keyword teknis spesifik
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-paper p-4">
                    <span className="text-xs font-bold text-ink flex items-center gap-1.5 mb-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      Keywords yang Terlewat:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {currentEvaluation.missingKeywords.length > 0 ? (
                        currentEvaluation.missingKeywords.map((kw, i) => (
                          <span
                            key={i}
                            className="rounded bg-amber-100/80 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                          >
                            {kw}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-emerald-700 font-semibold">
                          Lengkap! Tidak ada keyword krusial yang terlewat.
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Strengths & Improvements */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                      Kelebihan Jawaban:
                    </span>
                    <ul className="space-y-1 text-xs text-ink">
                      {currentEvaluation.strengths.map((str, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="text-emerald-600 font-bold">•</span>
                          <span>{str}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">
                      Area Peningkatan:
                    </span>
                    <ul className="space-y-1 text-xs text-ink">
                      {currentEvaluation.improvements.map((imp, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="text-amber-600 font-bold">•</span>
                          <span>{imp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Ideal Reference Answer */}
                <div className="rounded-xl border border-forest/20 bg-forest-tint/30 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-forest mb-1.5">
                    <Award className="h-4 w-4" />
                    <span>Contoh Jawaban Referensi:</span>
                  </div>
                  <p className="text-xs text-ink leading-relaxed italic">
                    &ldquo;{currentEvaluation.idealAnswer}&rdquo;
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: FINAL SESSION SCORECARD & PERSONALITY REPORT */}
        {step === "completed" && (
          <div className="rounded-2xl border border-line bg-paper-raised p-6 sm:p-8 shadow-sm space-y-8">
            {/* Pass / Fail Hero Verdict */}
            <div className={`rounded-2xl border p-6 ${verdictInfo.tone}`}>
              <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                <div className="space-y-2 max-w-2xl">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wider uppercase ${verdictInfo.pill}`}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {verdictInfo.badge}
                  </span>
                  <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
                    {verdictInfo.title}
                  </h2>
                  <p className="text-xs sm:text-sm leading-relaxed text-ink-soft">
                    {verdictInfo.desc}
                  </p>
                  <p className="text-xs text-ink-soft">
                    Target: <b>{role} ({level})</b>
                    {companyName.trim() ? <> di <b>{companyName.trim()}</b></> : ""} •{" "}
                    {evaluationsHistory.length} giliran dijawab.
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-5 rounded-xl border border-black/10 bg-white/85 px-6 py-4">
                  <div className="text-center">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                      Peluang Lolos
                    </span>
                    <span className="font-serif text-4xl font-bold text-forest">
                      {sessionSummary.passProbability}%
                    </span>
                  </div>
                  <div className="h-10 w-px bg-line" />
                  <div className="text-center">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                      Skor Total
                    </span>
                    <span className="font-serif text-3xl font-bold text-ink">
                      {sessionSummary.avgScore}
                    </span>
                  </div>
                </div>
              </div>
              <p className="mt-3 text-[11px] text-ink-soft">
                Catatan: Skor dan peluang lolos adalah hasil simulasi AI berdasarkan jawabanmu dalam sesi ini, bukan keputusan rekrutmen resmi perusahaan.
              </p>
            </div>

            {/* Radar Chart + Core Competency Bars */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-line bg-paper p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink mb-2">
                  Peta Kompetensi &amp; Kepribadian
                </h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="#e1e0d8" />
                      <PolarAngleAxis
                        dataKey="metric"
                        tick={{ fill: "#3c4863", fontSize: 11, fontWeight: 600 }}
                      />
                      <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                      <Radar
                        name="Skor"
                        dataKey="score"
                        stroke="#2f5d4f"
                        fill="#2f5d4f"
                        fillOpacity={0.28}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-line bg-paper p-5 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-ink">
                    Rincian Skor Kelayakan
                  </span>
                  <div className="mt-4 space-y-3.5">
                    {[
                      ["Kemampuan Teknis", sessionSummary.readiness.technical],
                      ["Kepribadian & STAR", sessionSummary.readiness.behavioral],
                      ["Kejelasan Komunikasi", sessionSummary.readiness.communication],
                      ["Kesesuaian Role / JD", sessionSummary.readiness.roleFit],
                    ].map(([label, score]) => (
                      <div key={String(label)}>
                        <div className="mb-1 flex justify-between text-xs font-semibold text-ink-soft">
                          <span>{label}</span>
                          <span className="text-ink">{score}/100</span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-paper-raised border border-line/60">
                          <div
                            className="h-full rounded-full bg-forest transition-all"
                            style={{ width: `${Number(score)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Voice Delivery Overview */}
                <div className="mt-5 rounded-lg border border-line bg-paper-raised p-3.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-forest flex items-center gap-1.5">
                    <Gauge className="h-3.5 w-3.5" />
                    Statistik Penyampaian Suara
                  </span>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="font-serif text-lg font-bold text-ink">
                        {sessionSummary.voiceStats.avgWpm ?? "—"}
                      </p>
                      <span className="text-[10px] text-ink-soft">Kata/Menit (Ideal 110-150)</span>
                    </div>
                    <div>
                      <p className="font-serif text-lg font-bold text-ink">
                        {sessionSummary.voiceStats.totalFillers}
                      </p>
                      <span className="text-[10px] text-ink-soft">Kata Pengisi (eee/um)</span>
                    </div>
                    <div>
                      <p className="font-serif text-lg font-bold text-ink">
                        {sessionSummary.voiceStats.totalLongPauses}
                      </p>
                      <span className="text-[10px] text-ink-soft">Jeda Panjang (&gt;0,6 dtk)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Dedicated Personality & Work Style Section */}
            <div className="rounded-xl border border-forest/20 bg-forest-tint/25 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-bold text-ink flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-forest" />
                  Analisis Kepribadian &amp; Gaya Kerja
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {sessionSummary.personality.traits.map((trait, idx) => (
                    <span
                      key={idx}
                      className="rounded-full bg-white border border-forest/20 px-2.5 py-0.5 text-[11px] font-semibold text-forest"
                    >
                      {trait}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg border border-line bg-paper-raised p-3 sm:col-span-2 lg:col-span-1">
                  <span className="text-[10px] font-bold uppercase text-ink-soft">
                    Problem Solving
                  </span>
                  <p className="mt-1 text-xs font-bold text-ink">
                    {sessionSummary.personality.problemSolvingStyle}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-paper-raised p-3 sm:col-span-2 lg:col-span-1">
                  <span className="text-[10px] font-bold uppercase text-ink-soft">
                    Gaya Komunikasi
                  </span>
                  <p className="mt-1 text-xs font-bold text-ink">
                    {sessionSummary.personality.communicationStyle}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-paper-raised p-3">
                  <span className="text-[10px] font-bold uppercase text-ink-soft">
                    Ownership &amp; Inisiatif
                  </span>
                  <p className="mt-1 font-serif text-xl font-bold text-forest">
                    {sessionSummary.personality.ownership}/100
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-paper-raised p-3">
                  <span className="text-[10px] font-bold uppercase text-ink-soft">
                    Kolaborasi Tim
                  </span>
                  <p className="mt-1 font-serif text-xl font-bold text-forest">
                    {sessionSummary.personality.collaboration}/100
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-paper-raised p-3">
                  <span className="text-[10px] font-bold uppercase text-ink-soft">
                    Ketenangan (Composure)
                  </span>
                  <p className="mt-1 font-serif text-xl font-bold text-forest">
                    {sessionSummary.personality.composure}/100
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-ink">
                {sessionSummary.personality.summary}
              </p>
            </div>

            {/* Session-wide English Grammar & Phrasing Summary */}
            {sessionSummary.languageCoaching.hasData && (
              <div className="rounded-xl border border-line bg-paper p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-serif text-lg font-bold text-ink flex items-center gap-2">
                    <Languages className="h-5 w-5 text-forest" />
                    Rangkuman Grammar, Pilihan Kata &amp; Perbaikan
                  </h3>
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    <span className="rounded-lg border border-line bg-paper-raised px-3 py-1">
                      Grammar: <span className="text-forest">{sessionSummary.languageCoaching.grammarAvg}/100</span>
                    </span>
                    <span className="rounded-lg border border-line bg-paper-raised px-3 py-1">
                      Vocabulary: <span className="text-forest">{sessionSummary.languageCoaching.vocabularyAvg}/100</span>
                    </span>
                    <span className="rounded-lg border border-line bg-paper-raised px-3 py-1">
                      Fluency: <span className="text-forest">{sessionSummary.languageCoaching.fluencyAvg}/100</span>
                    </span>
                  </div>
                </div>

                {sessionSummary.languageCoaching.grammarCorrections.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                      Daftar Grammar yang Perlu Diperbaiki
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {sessionSummary.languageCoaching.grammarCorrections.map((g, i) => (
                        <div key={i} className="rounded-lg border border-line bg-paper-raised p-3 text-xs space-y-1">
                          <p className="text-rose-800 line-through">{g.original}</p>
                          <p className="font-semibold text-emerald-800">→ {g.corrected}</p>
                          <p className="text-[11px] text-ink-soft">{g.explanation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {sessionSummary.languageCoaching.vocabularyUpgrades.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                      Upgrade Pilihan Kata (Word Choice)
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {sessionSummary.languageCoaching.vocabularyUpgrades.map((v, i) => (
                        <div key={i} className="rounded-lg border border-line bg-paper-raised p-3 text-xs space-y-1">
                          <p>
                            <span className="text-ink-soft">&ldquo;{v.casualPhrase}&rdquo;</span> →{" "}
                            <span className="font-bold text-forest">&ldquo;{v.professionalPhrase}&rdquo;</span>
                          </p>
                          <p className="text-[11px] text-ink-soft">{v.contextTip}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {sessionSummary.languageCoaching.answerMistakes.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                      Poin Kesalahan &amp; Jawaban yang Tepat
                    </p>
                    <div className="grid gap-2">
                      {sessionSummary.languageCoaching.answerMistakes.map((m, i) => (
                        <div key={i} className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs space-y-1">
                          <p className="text-amber-950"><b>Kurang tepat:</b> {m.mistake}</p>
                          <p className="text-emerald-950"><b>Seharusnya:</b> {m.betterApproach}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Detailed Questions & Audio Replay Summary */}
            <div className="space-y-4">
              <h3 className="font-serif text-lg font-bold text-ink">
                Riwayat Pertanyaan, Rekaman Suara &amp; Masukan
              </h3>
              <div className="divide-y divide-line rounded-xl border border-line bg-paper overflow-hidden">
                {evaluationsHistory.map((item, idx) => (
                  <div key={idx} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-4">
                      <span className="text-xs font-bold text-ink">
                        Q{idx + 1}: {item.question.question}
                      </span>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold ${item.evaluation.score >= 80
                          ? "bg-emerald-100 text-emerald-800"
                          : item.evaluation.score >= 60
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-800"
                          }`}
                      >
                        Skor: {item.evaluation.score}/100
                      </span>
                    </div>

                    <div className="text-xs text-ink-soft bg-paper-raised p-2.5 rounded border border-line/60">
                      <b>Jawabanmu:</b> &ldquo;{item.answer}&rdquo;
                    </div>

                    <div className="text-xs text-forest">
                      <b>Saran Utama:</b>{" "}
                      {item.evaluation.improvements[0] || "Pertahankan akurasi penjelasan."}
                    </div>

                    {item.audioUrl && (
                      <div className="max-w-md rounded-lg border border-line bg-paper-raised p-3">
                        <p className="mb-1.5 text-[11px] font-semibold text-ink">
                          Putar Ulang Rekaman
                          {item.deliveryMetrics
                            ? ` · ${item.deliveryMetrics.durationSeconds} dtk (${item.deliveryMetrics.wordsPerMinute ?? "—"} kata/mnt)`
                            : ""}
                        </p>
                        <audio controls src={item.audioUrl} className="w-full h-9" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    discardSessionRecordings();
                    setEvaluationsHistory([]);
                    setCurrentEvaluation(null);
                    setUserAnswer("");
                    setStep("setup");
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-line bg-paper-raised px-4 py-2.5 text-xs font-semibold text-ink hover:border-forest cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Coba Interview Lagi</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyReport()}
                  className="flex items-center gap-1.5 rounded-xl border border-line bg-paper-raised px-4 py-2.5 text-xs font-semibold text-ink hover:border-forest cursor-pointer"
                >
                  <Copy className="h-4 w-4" />
                  <span>Salin Laporan</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                <Link
                  to="/jobs"
                  className="rounded-xl border border-line bg-paper-raised px-4 py-2.5 text-xs font-semibold text-ink hover:border-forest"
                >
                  Cari Lowongan Sesuai
                </Link>
                <Link
                  to="/dashboard"
                  className="rounded-xl bg-forest px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-forest-dark"
                >
                  Kembali ke Dashboard
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
