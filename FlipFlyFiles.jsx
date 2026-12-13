import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Disc3,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Pause,
  FileText,
  ExternalLink,
  CheckCircle2,
  Circle,
  Users,
  Music,
  FolderKanban,
  Copy,
  Check,
  Upload,
  X,
  Download,
  Sparkles,
  Wifi,
  WifiOff,
  Edit3,
} from 'lucide-react';

// あなたのFirebase設定
const firebaseConfig = {
  apiKey: "AIzaSyDNWxuQfd-1gFyqKXGGhWvs8S8_4UEx2Kk",
  authDomain: "flip-fly-files.firebaseapp.com",
  projectId: "flip-fly-files",
  storageBucket: "flip-fly-files.firebasestorage.app",
  messagingSenderId: "153741558105",
  appId: "1:153741558105:web:5877ceb6c299f81a328c48",
  measurementId: "G-PW10FRZ50W"
};

let app = null;
let auth = null;
let db = null;

try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
} catch (err) {
  console.error('Firebase init error:', err);
}

const DEFAULT_MEMBERS = ['itachi', 'Ixtab', 'lap', 'ns hack', 'tmswg'];

const TRACK_STATUS_OPTIONS = [
  'Demo / Idea',
  'Recording',
  'Mix / Master',
  'Ready to Drop',
  'Released',
];

const MEMBER_PROGRESS_OPTIONS = [
  'Not Started',
  'Lyrics WIP',
  'Rec Done',
  'Approved',
];

const createTrack = (overrides = {}) => ({
  id: `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  title: 'Untitled Track',
  producer: '',
  participants: ['itachi'],
  lyrics: '',
  beatPurchased: false,
  beatUrl: '',
  licenseFile: null, // { name, dataUrl, type }
  coverImage: null,  // { name, dataUrl }
  audioFile: null,   // { name, dataUrl }
  status: 'Demo / Idea',
  memberProgress: {
    itachi: 'Lyrics WIP',
  },
  bpm: 140,
  ...overrides,
});

const INITIAL_DATA = {
  projects: [
    {
      id: 'proj-fff-01',
      title: 'Flip Fly Files',
      type: 'Mixtape',
      releaseDate: '2027-02-14',
      description: 'Crew mixtape hub for tracking beats, lyrics, licenses, and member progress.',
      coverImage: null,
      trackIds: ['trk-1', 'trk-2'],
    },
  ],
  tracks: {
    'trk-1': createTrack({
      id: 'trk-1',
      title: 'Midnight Bounce',
      producer: 'itachi',
      participants: ['itachi', 'Ixtab', 'lap'],
      lyrics: '[Verse 1]\nLate night lights on the block...\nKeep it moving till the morning drops.',
      beatPurchased: true,
      beatUrl: 'https://example.com/beat-1',
      status: 'Recording',
      bpm: 144,
      memberProgress: {
        itachi: 'Rec Done',
        Ixtab: 'Lyrics WIP',
        lap: 'Not Started',
      },
    }),
    'trk-2': createTrack({
      id: 'trk-2',
      title: 'Triple F Anthem',
      producer: 'tmswg',
      participants: ['itachi', 'ns hack', 'tmswg'],
      lyrics: '[Hook]\nFlip Fly Files on repeat...',
      beatPurchased: false,
      beatUrl: '',
      status: 'Demo / Idea',
      bpm: 138,
      memberProgress: {
        itachi: 'Lyrics WIP',
        'ns hack': 'Not Started',
        tmswg: 'Approved',
      },
    }),
  },
  standaloneTrackIds: ['trk-3'],
};

INITIAL_DATA.tracks['trk-3'] = createTrack({
  id: 'trk-3',
  title: 'Solo Pilot',
  producer: 'itachi',
  participants: ['itachi'],
  lyrics: '[Verse]\nSingle cut test...',
  beatPurchased: true,
  beatUrl: 'https://example.com/solo-pilot',
  status: 'Mix / Master',
  bpm: 150,
  memberProgress: {
    itachi: 'Rec Done',
  },
});

export default function FlipFlyFiles() {
  const [roomId, setRoomId] = useState(() => {
    return localStorage.getItem('fff_room_id') || 'FLIP-FLY-FILES';
  });
  const [roomInput, setRoomInput] = useState(roomId);
  const [user, setUser] = useState(null);
  const [syncStatus, setSyncStatus] = useState('connecting');

  const [store, setStore] = useState(() => {
    try {
      const saved = localStorage.getItem('fff_store_FLIP-FLY-FILES');
      return saved ? JSON.parse(saved) : INITIAL_DATA;
    } catch {
      return INITIAL_DATA;
    }
  });

  const [activeTab, setActiveTab] = useState('projects'); // 'projects' | 'singles' | 'progress'
  const [selectedProjectId, setSelectedProjectId] = useState('proj-fff-01');
  const [editingTrackId, setEditingTrackId] = useState(null);
  const [progressFilterProjectId, setProgressFilterProjectId] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [newMemberName, setNewMemberName] = useState('');
  const [draggedTrackId, setDraggedTrackId] = useState(null);
  const [dragContext, setDragContext] = useState(null); // { type: 'project' | 'singles', projectId?: string }

  // Audio playback state
  const [playingTrackId, setPlayingTrackId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef(null);
  const synthTimerRef = useRef(null);
  const audioCtxRef = useRef(null);

  const isRemoteUpdateRef = useRef(false);

  // Firebase Auth & Firestore listener
  useEffect(() => {
    if (!auth || !db) {
      setSyncStatus('local');
      return;
    }

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
      } else {
        try {
          await signInAnonymously(auth);
        } catch (e) {
          console.error('Anonymous sign-in error:', e);
          setSyncStatus('local');
        }
      }
    });

    return () => unsubAuth();
  }, []);

  useEffect(() => {
    localStorage.setItem('fff_room_id', roomId);
    if (!db || !user) return;

    setSyncStatus('syncing');
    const docRef = doc(db, 'flipFlyFilesRooms', roomId);

    const unsubSnap = onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          const remoteData = snap.data()?.payload;
          if (remoteData && remoteData.tracks && remoteData.projects) {
            isRemoteUpdateRef.current = true;
            setStore(remoteData);
            localStorage.setItem(`fff_store_${roomId}`, JSON.stringify(remoteData));
          }
        } else {
          setDoc(docRef, {
            payload: store,
            updatedAt: serverTimestamp(),
          }).catch((e) => console.error('Initial doc write error:', e));
        }
        setSyncStatus('live');
      },
      (err) => {
        console.error('Firestore snapshot error:', err);
        setSyncStatus('local');
      }
    );

    return () => unsubSnap();
  }, [roomId, user]);

  // Save changes locally and push to Firestore
  const updateStore = (updater) => {
    setStore((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      try {
        localStorage.setItem(`fff_store_${roomId}`, JSON.stringify(next));
      } catch (e) {
        console.warn('LocalStorage quota warning:', e);
      }
      if (db && user && !isRemoteUpdateRef.current) {
        const docRef = doc(db, 'flipFlyFilesRooms', roomId);
        setDoc(docRef, { payload: next, updatedAt: serverTimestamp() }).catch((err) =>
          console.error('Firestore write error:', err)
        );
      }
      isRemoteUpdateRef.current = false;
      return next;
    });
  };

  // Stop synth / audio on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, []);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (synthTimerRef.current) {
      clearInterval(synthTimerRef.current);
      synthTimerRef.current = null;
    }
    setIsPlaying(false);
  };

  const playSynthPulse = (bpm = 140) => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContextClass();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    let step = 0;
    const notes = [110, 110, 130.81, 146.83, 110, 164.81, 146.83, 130.81];
    const intervalMs = Math.max(120, Math.round((60 / bpm / 2) * 1000));

    const triggerNote = () => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[step % notes.length], ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + intervalMs / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + intervalMs / 1000);
      step += 1;
    };

    triggerNote();
    synthTimerRef.current = setInterval(triggerNote, intervalMs);
  };

  const togglePlayTrack = (track) => {
    if (!track) return;
    if (playingTrackId === track.id && isPlaying) {
      stopPlayback();
      return;
    }

    stopPlayback();
    setPlayingTrackId(track.id);
    setIsPlaying(true);

    if (track.audioFile?.dataUrl && audioRef.current) {
      audioRef.current.src = track.audioFile.dataUrl;
      audioRef.current.play().catch(() => {
        playSynthPulse(track.bpm || 140);
      });
    } else {
      playSynthPulse(track.bpm || 140);
    }
  };

  // File to DataURL helper
  const readFileAsDataUrl = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  // Project actions
  const handleCreateProject = () => {
    const newProj = {
      id: `proj-${Date.now()}`,
      title: 'New Tape / Album',
      type: 'Mixtape',
      releaseDate: '',
      description: '',
      coverImage: null,
      trackIds: [],
    };
    updateStore((prev) => ({
      ...prev,
      projects: [...prev.projects, newProj],
    }));
    setSelectedProjectId(newProj.id);
  };

  const handleDeleteProject = (projectId) => {
    updateStore((prev) => {
      const remainingProjects = prev.projects.filter((p) => p.id !== projectId);
      const nextSelected =
        selectedProjectId === projectId
          ? remainingProjects[0]?.id || null
          : selectedProjectId;
      if (nextSelected) setSelectedProjectId(nextSelected);
      return {
        ...prev,
        projects: remainingProjects,
      };
    });
  };

  const handleUpdateProject = (projectId, patch) => {
    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === projectId ? { ...p, ...patch } : p)),
    }));
  };

  const handleProjectCoverUpload = async (projectId, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    handleUpdateProject(projectId, {
      coverImage: { name: file.name, dataUrl },
    });
  };

  // Track actions
  const addTrackToProject = (projectId) => {
    const proj = store.projects.find((p) => p.id === projectId);
    const newTrk = createTrack({
      title: `Track ${(proj?.trackIds.length || 0) + 1}`,
      coverImage: proj?.coverImage || null,
    });
    updateStore((prev) => ({
      ...prev,
      tracks: { ...prev.tracks, [newTrk.id]: newTrk },
      projects: prev.projects.map((p) =>
        p.id === projectId ? { ...p, trackIds: [...p.trackIds, newTrk.id] } : p
      ),
    }));
    setEditingTrackId(newTrk.id);
  };

  const importExistingTrackToProject = (projectId, existingTrackId) => {
    if (!existingTrackId) return;
    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId && !p.trackIds.includes(existingTrackId)
          ? { ...p, trackIds: [...p.trackIds, existingTrackId] }
          : p
      ),
    }));
  };

  const removeTrackFromProject = (projectId, trackId) => {
    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }
          : p
      ),
    }));
  };

  const addSingleTrack = () => {
    const newTrk = createTrack({
      title: `Single ${store.standaloneTrackIds.length + 1}`,
    });
    updateStore((prev) => ({
      ...prev,
      tracks: { ...prev.tracks, [newTrk.id]: newTrk },
      standaloneTrackIds: [...prev.standaloneTrackIds, newTrk.id],
    }));
    setEditingTrackId(newTrk.id);
  };

  const deleteTrackPermanently = (trackId) => {
    if (playingTrackId === trackId) stopPlayback();
    if (editingTrackId === trackId) setEditingTrackId(null);
    updateStore((prev) => {
      const nextTracks = { ...prev.tracks };
      delete nextTracks[trackId];
      return {
        ...prev,
        tracks: nextTracks,
        standaloneTrackIds: prev.standaloneTrackIds.filter((id) => id !== trackId),
        projects: prev.projects.map((p) => ({
          ...p,
          trackIds: p.trackIds.filter((id) => id !== trackId),
        })),
      };
    });
  };

  const updateTrack = (trackId, patch) => {
    updateStore((prev) => ({
      ...prev,
      tracks: {
        ...prev.tracks,
        [trackId]: {
          ...prev.tracks[trackId],
          ...patch,
        },
      },
    }));
  };

  const moveTrackInList = (listIds, index, direction, onReorder) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= listIds.length) return;
    const copy = [...listIds];
    const [removed] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, removed);
    onReorder(copy);
  };

  const handleDropReorder = (listIds, targetTrackId, onReorder) => {
    if (!draggedTrackId || draggedTrackId === targetTrackId) return;
    const fromIdx = listIds.indexOf(draggedTrackId);
    const toIdx = listIds.indexOf(targetTrackId);
    if (fromIdx === -1 || toIdx === -1) return;
    const copy = [...listIds];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onReorder(copy);
    setDraggedTrackId(null);
  };

  const copyText = (text, key) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Collect all members across tracks & defaults
  const allMembers = Array.from(
    new Set([
      ...DEFAULT_MEMBERS,
      ...Object.values(store.tracks).flatMap((t) => [
        ...(t.participants || []),
        ...Object.keys(t.memberProgress || {}),
      ]),
    ])
  );

  const activeProject =
    store.projects.find((p) => p.id === selectedProjectId) || store.projects[0] || null;
  const editingTrack = editingTrackId ? store.tracks[editingTrackId] : null;
  const activePlayingTrack = playingTrackId ? store.tracks[playingTrackId] : null;

  // Filtered tracks for progress tab
  const tracksForProgress = (() => {
    if (progressFilterProjectId === 'ALL') {
      return Object.values(store.tracks);
    }
    if (progressFilterProjectId === 'SINGLES') {
      return store.standaloneTrackIds.map((id) => store.tracks[id]).filter(Boolean);
    }
    const proj = store.projects.find((p) => p.id === progressFilterProjectId);
    if (!proj) return [];
    return proj.trackIds.map((id) => store.tracks[id]).filter(Boolean);
  })();

  const filteredSearch = (q) => q.toLowerCase().includes(searchQuery.trim().toLowerCase());

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-28">
      <audio
        ref={audioRef}
        onEnded={() => setIsPlaying(false)}
        className="hidden"
      />

      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-400 text-zinc-950 flex items-center justify-center font-black">
              <Disc3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
                Flip Fly Files
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-amber-300">
                  STUDIO HUB
                </span>
              </h1>
              <p className="text-xs text-zinc-400">
                Tracks, Tapes, Beat Licenses & Member Progress
              </p>
            </div>
          </div>

          {/* Room Sync Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${
                syncStatus === 'live'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : syncStatus === 'syncing'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400'
              }`}
            >
              {syncStatus === 'live' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              {syncStatus === 'live'
                ? 'Synced'
                : syncStatus === 'syncing'
                ? 'Syncing...'
                : 'Local'}
            </span>

            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="Room ID"
              className="w-36 sm:w-44 px-2.5 py-1.5 text-xs rounded-lg bg-zinc-900 border border-zinc-700 text-white focus:outline-none focus:border-amber-400"
            />
            <button
              onClick={() => setRoomId(roomInput.trim() || 'FLIP-FLY-FILES')}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-400 text-zinc-950 hover:bg-amber-300 transition"
            >
              Join Room
            </button>
          </div>
        </div>

        {/* Navigation Tabs & Search */}
        <div className="max-w-6xl mx-auto px-4 pb-3 flex flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
            <button
              onClick={() => setActiveTab('projects')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'projects'
                  ? 'bg-amber-400 text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              Albums / Mixtapes
            </button>
            <button
              onClick={() => setActiveTab('singles')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'singles'
                  ? 'bg-amber-400 text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              Singles
            </button>
            <button
              onClick={() => setActiveTab('progress')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'progress'
                  ? 'bg-amber-400 text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Member Progress
            </button>
          </nav>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, producer, member..."
            className="w-full sm:w-64 px-3 py-1.5 text-xs rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-400"
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 pt-6">
        {/* TAB 1: ALBUMS / MIXTAPES (PROJECTS) */}
        {activeTab === 'projects' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Project List Sidebar */}
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-400">
                  Projects ({store.projects.length})
                </h2>
                <button
                  onClick={handleCreateProject}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 text-zinc-950 text-xs font-bold hover:bg-amber-300 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Project
                </button>
              </div>

              <div className="space-y-2">
                {store.projects.map((proj) => {
                  const isSelected = activeProject?.id === proj.id;
                  return (
                    <div
                      key={proj.id}
                      onClick={() => setSelectedProjectId(proj.id)}
                      className={`p-3 rounded-xl border cursor-pointer transition flex items-center gap-3 ${
                        isSelected
                          ? 'bg-zinc-900 border-amber-400'
                          : 'bg-zinc-900/50 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <div className="w-14 h-14 rounded-lg bg-zinc-800 overflow-hidden shrink-0 flex items-center justify-center border border-zinc-700">
                        {proj.coverImage?.dataUrl ? (
                          <img
                            src={proj.coverImage.dataUrl}
                            alt={proj.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-6 h-6 text-zinc-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-amber-300">
                            {proj.type}
                          </span>
                          {proj.releaseDate && (
                            <span className="text-[11px] text-zinc-400 font-mono">
                              {proj.releaseDate}
                            </span>
                          )}
                        </div>
                        <p className="font-bold text-sm truncate mt-0.5">{proj.title}</p>
                        <p className="text-xs text-zinc-400">
                          {proj.trackIds.length} tracks
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Selected Project Detail & Tracklist */}
            <div className="lg:col-span-8">
              {activeProject ? (
                <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-6">
                  {/* Project Header with Shared Cover */}
                  <div className="flex flex-col sm:flex-row gap-5 pb-5 border-b border-zinc-800">
                    <div className="shrink-0 space-y-2">
                      <div className="w-36 h-36 rounded-xl bg-zinc-800 border border-zinc-700 overflow-hidden flex items-center justify-center">
                        {activeProject.coverImage?.dataUrl ? (
                          <img
                            src={activeProject.coverImage.dataUrl}
                            alt={activeProject.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-10 h-10 text-zinc-500" />
                        )}
                      </div>
                      <label className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5" />
                        Shared Cover
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleProjectCoverUpload(activeProject.id, e)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="flex-1 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <input
                          type="text"
                          value={activeProject.title}
                          onChange={(e) =>
                            handleUpdateProject(activeProject.id, { title: e.target.value })
                          }
                          className="w-full text-xl font-extrabold bg-transparent border-b border-transparent focus:border-amber-400 focus:outline-none pb-1"
                        />
                        {store.projects.length > 1 && (
                          <button
                            onClick={() => handleDeleteProject(activeProject.id)}
                            title="Delete project"
                            className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Format
                          </label>
                          <select
                            value={activeProject.type}
                            onChange={(e) =>
                              handleUpdateProject(activeProject.id, { type: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs"
                          >
                            <option value="Mixtape">Mixtape</option>
                            <option value="Album">Album</option>
                            <option value="EP">EP</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Target Release Date
                          </label>
                          <input
                            type="date"
                            value={activeProject.releaseDate || ''}
                            onChange={(e) =>
                              handleUpdateProject(activeProject.id, {
                                releaseDate: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          Concept / Rollout Notes
                        </label>
                        <textarea
                          rows={2}
                          value={activeProject.description || ''}
                          onChange={(e) =>
                            handleUpdateProject(activeProject.id, {
                              description: e.target.value,
                            })
                          }
                          placeholder="Vibe, visual direction, rollout plan..."
                          className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-xs focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Project Tracklist Controls */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">
                        Tracklist ({activeProject.trackIds.length})
                      </h3>
                      <div className="flex items-center gap-2 flex-wrap">
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            importExistingTrackToProject(activeProject.id, e.target.value);
                            e.target.value = '';
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs text-zinc-200"
                        >
                          <option value="">+ Import existing track...</option>
                          {Object.values(store.tracks).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.title} ({t.producer || 'No prod'})
                            </option>
                          ))}
                        </select>

                        <button
                          onClick={() => addTrackToProject(activeProject.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 text-zinc-950 text-xs font-bold hover:bg-amber-300 transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Track
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {activeProject.trackIds.map((trkId, idx) => {
                        const trk = store.tracks[trkId];
                        if (!trk) return null;
                        if (
                          searchQuery &&
                          !filteredSearch(
                            `${trk.title} ${trk.producer} ${(trk.participants || []).join(' ')}`
                          )
                        ) {
                          return null;
                        }
                        const coverSrc =
                          trk.coverImage?.dataUrl || activeProject.coverImage?.dataUrl;
                        const isThisPlaying = playingTrackId === trk.id && isPlaying;

                        return (
                          <div
                            key={trk.id}
                            draggable
                            onDragStart={() => {
                              setDraggedTrackId(trk.id);
                              setDragContext({
                                type: 'project',
                                projectId: activeProject.id,
                              });
                            }}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (
                                dragContext?.type === 'project' &&
                                dragContext.projectId === activeProject.id
                              ) {
                                handleDropReorder(
                                  activeProject.trackIds,
                                  trk.id,
                                  (nextIds) =>
                                    handleUpdateProject(activeProject.id, {
                                      trackIds: nextIds,
                                    })
                                );
                              }
                            }}
                            className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 hover:border-zinc-700 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-6 text-center text-xs font-mono text-zinc-500">
                                {String(idx + 1).padStart(2, '0')}
                              </span>

                              <button
                                onClick={() => togglePlayTrack(trk)}
                                className="relative w-11 h-11 rounded-lg bg-zinc-800 overflow-hidden shrink-0 group flex items-center justify-center"
                                title="Preview track"
                              >
                                {coverSrc ? (
                                  <img
                                    src={coverSrc}
                                    alt={trk.title}
                                    className="w-full h-full object-cover opacity-80 group-hover:opacity-50"
                                  />
                                ) : null}
                                <span className="relative z-10 w-7 h-7 rounded-full bg-zinc-950/80 flex items-center justify-center text-amber-400">
                                  {isThisPlaying ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 ml-0.5" />
                                  )}
                                </span>
                              </button>

                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-sm truncate">
                                    {trk.title}
                                  </span>
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                                    {trk.status}
                                  </span>
                                  {trk.beatPurchased && (
                                    <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-medium">
                                      Beat Bought
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-zinc-400 truncate mt-0.5">
                                  Prod: {trk.producer || '—'} · Members:{' '}
                                  {(trk.participants || []).join(', ') || '—'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() =>
                                  moveTrackInList(
                                    activeProject.trackIds,
                                    idx,
                                    -1,
                                    (nextIds) =>
                                      handleUpdateProject(activeProject.id, {
                                        trackIds: nextIds,
                                      })
                                  )
                                }
                                disabled={idx === 0}
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                                title="Move up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  moveTrackInList(
                                    activeProject.trackIds,
                                    idx,
                                    1,
                                    (nextIds) =>
                                      handleUpdateProject(activeProject.id, {
                                        trackIds: nextIds,
                                      })
                                  )
                                }
                                disabled={idx === activeProject.trackIds.length - 1}
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                                title="Move down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setEditingTrackId(trk.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                onClick={() =>
                                  removeTrackFromProject(activeProject.id, trk.id)
                                }
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-800"
                                title="Remove from project"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {activeProject.trackIds.length === 0 && (
                        <div className="text-center py-10 border border-dashed border-zinc-800 rounded-xl text-xs text-zinc-500">
                          No tracks in this project yet. Click &ldquo;Add Track&rdquo; to start.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* TAB 2: SINGLES */}
        {activeTab === 'singles' && (
          <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold">Standalone Singles</h2>
                <p className="text-xs text-zinc-400">
                  Individual releases with custom cover art, licenses, lyrics & previews.
                </p>
              </div>
              <button
                onClick={addSingleTrack}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 text-zinc-950 text-xs font-bold hover:bg-amber-300 transition"
              >
                <Plus className="w-4 h-4" />
                Add Single
              </button>
            </div>

            <div className="space-y-2">
              {store.standaloneTrackIds.map((trkId, idx) => {
                const trk = store.tracks[trkId];
                if (!trk) return null;
                if (
                  searchQuery &&
                  !filteredSearch(
                    `${trk.title} ${trk.producer} ${(trk.participants || []).join(' ')}`
                  )
                ) {
                  return null;
                }
                const isThisPlaying = playingTrackId === trk.id && isPlaying;

                return (
                  <div
                    key={trk.id}
                    draggable
                    onDragStart={() => {
                      setDraggedTrackId(trk.id);
                      setDragContext({ type: 'singles' });
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragContext?.type === 'singles') {
                        handleDropReorder(
                          store.standaloneTrackIds,
                          trk.id,
                          (nextIds) =>
                            updateStore((prev) => ({
                              ...prev,
                              standaloneTrackIds: nextIds,
                            }))
                        );
                      }
                    }}
                    className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        onClick={() => togglePlayTrack(trk)}
                        className="w-12 h-12 rounded-lg bg-zinc-800 overflow-hidden shrink-0 flex items-center justify-center"
                      >
                        {trk.coverImage?.dataUrl ? (
                          <img
                            src={trk.coverImage.dataUrl}
                            alt={trk.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Music className="w-5 h-5 text-zinc-500" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm truncate">{trk.title}</span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            {trk.status}
                          </span>
                          {trk.beatPurchased && (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                              Beat Bought
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">
                          Prod: {trk.producer || '—'} · Members:{' '}
                          {(trk.participants || []).join(', ') || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => togglePlayTrack(trk)}
                        className="p-2 rounded-lg text-amber-400 hover:bg-zinc-800"
                      >
                        {isThisPlaying ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        onClick={() =>
                          moveTrackInList(
                            store.standaloneTrackIds,
                            idx,
                            -1,
                            (nextIds) =>
                              updateStore((prev) => ({
                                ...prev,
                                standaloneTrackIds: nextIds,
                              }))
                          )
                        }
                        disabled={idx === 0}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() =>
                          moveTrackInList(
                            store.standaloneTrackIds,
                            idx,
                            1,
                            (nextIds) =>
                              updateStore((prev) => ({
                                ...prev,
                                standaloneTrackIds: nextIds,
                              }))
                          )
                        }
                        disabled={idx === store.standaloneTrackIds.length - 1}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditingTrackId(trk.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => deleteTrackPermanently(trk.id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: MEMBER PROGRESS */}
        {activeTab === 'progress' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
              <div>
                <h2 className="text-base font-extrabold">Member Progress Overview</h2>
                <p className="text-xs text-zinc-400">
                  Track status per participant across projects and singles.
                </p>
              </div>
              <select
                value={progressFilterProjectId}
                onChange={(e) => setProgressFilterProjectId(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs"
              >
                <option value="ALL">All Tracks</option>
                <option value="SINGLES">Singles Only</option>
                {store.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.type})
                  </option>
                ))}
              </select>
            </div>

            {/* Summary Cards per Member */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {allMembers.map((member) => {
                const assigned = tracksForProgress.filter((t) =>
                  (t.participants || []).includes(member)
                );
                const doneCount = assigned.filter((t) => {
                  const st = t.memberProgress?.[member];
                  return st === 'Rec Done' || st === 'Approved';
                }).length;
                const pct =
                  assigned.length > 0 ? Math.round((doneCount / assigned.length) * 100) : 0;

                return (
                  <div
                    key={member}
                    className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-amber-300">{member}</span>
                      <span className="text-xs font-mono text-zinc-400">
                        {doneCount}/{assigned.length}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-zinc-400">{pct}% Rec / Approved</p>
                  </div>
                );
              })}
            </div>

            {/* Matrix Table */}
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400">
                    <th className="p-3 font-bold">Track</th>
                    {allMembers.map((m) => (
                      <th key={m} className="p-3 font-bold">
                        {m}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tracksForProgress.map((trk) => (
                    <tr key={trk.id} className="border-b border-zinc-800/60">
                      <td className="p-3 font-bold whitespace-nowrap">{trk.title}</td>
                      {allMembers.map((m) => {
                        const isPart = (trk.participants || []).includes(m);
                        const currentVal = trk.memberProgress?.[m] || 'Not Started';
                        return (
                          <td key={m} className="p-3">
                            {isPart ? (
                              <select
                                value={currentVal}
                                onChange={(e) =>
                                  updateTrack(trk.id, {
                                    memberProgress: {
                                      ...(trk.memberProgress || {}),
                                      [m]: e.target.value,
                                    },
                                  })
                                }
                                className="px-2 py-1 rounded bg-zinc-800 border border-zinc-700 text-xs"
                              >
                                {MEMBER_PROGRESS_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Track Detail Modal */}
      {editingTrack && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-zinc-900 border border-zinc-700 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Edit Track Details
              </h3>
              <button
                onClick={() => setEditingTrackId(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Track Title</label>
                <input
                  type="text"
                  value={editingTrack.title}
                  onChange={(e) => updateTrack(editingTrack.id, { title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Producer</label>
                <input
                  type="text"
                  value={editingTrack.producer || ''}
                  onChange={(e) =>
                    updateTrack(editingTrack.id, { producer: e.target.value })
                  }
                  placeholder="Producer name"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Release Status</label>
                <select
                  value={editingTrack.status}
                  onChange={(e) => updateTrack(editingTrack.id, { status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm"
                >
                  {TRACK_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">BPM</label>
                <input
                  type="number"
                  value={editingTrack.bpm || 140}
                  onChange={(e) =>
                    updateTrack(editingTrack.id, { bpm: Number(e.target.value) || 140 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm"
                />
              </div>
            </div>

            {/* Participants */}
            <div className="space-y-2">
              <label className="block text-xs text-zinc-400">Participants</label>
              <div className="flex flex-wrap gap-1.5">
                {allMembers.map((member) => {
                  const active = (editingTrack.participants || []).includes(member);
                  return (
                    <button
                      key={member}
                      type="button"
                      onClick={() => {
                        const current = editingTrack.participants || [];
                        const next = active
                          ? current.filter((m) => m !== member)
                          : [...current, member];
                        updateTrack(editingTrack.id, { participants: next });
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                        active
                          ? 'bg-amber-400 text-zinc-950 border-amber-400'
                          : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                      }`}
                    >
                      {member}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="Add custom member..."
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = newMemberName.trim();
                    if (!trimmed) return;
                    const current = editingTrack.participants || [];
                    if (!current.includes(trimmed)) {
                      updateTrack(editingTrack.id, {
                        participants: [...current, trimmed],
                      });
                    }
                    setNewMemberName('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-xs font-semibold"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Beat Purchase & Link */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingTrack.beatPurchased)}
                  onChange={(e) =>
                    updateTrack(editingTrack.id, { beatPurchased: e.target.checked })
                  }
                  className="rounded accent-amber-400"
                />
                Beat Purchased / Cleared
              </label>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Beat Link (URL)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={editingTrack.beatUrl || ''}
                    onChange={(e) =>
                      updateTrack(editingTrack.id, { beatUrl: e.target.value })
                    }
                    placeholder="https://..."
                    className="flex-1 px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-xs"
                  />
                  {editingTrack.beatUrl && (
                    <a
                      href={editingTrack.beatUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs inline-flex items-center gap-1 text-amber-300"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open
                    </a>
                  )}
                </div>
              </div>

              {/* License Proof (PDF / Image) */}
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  License Proof (PDF / Image)
                </label>
                <div className="flex items-center gap-3 flex-wrap">
                  <label className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Upload Proof
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const dataUrl = await readFileAsDataUrl(file);
                        updateTrack(editingTrack.id, {
                          licenseFile: {
                            name: file.name,
                            dataUrl,
                            type: file.type,
                          },
                        });
                      }}
                      className="hidden"
                    />
                  </label>

                  {editingTrack.licenseFile?.dataUrl && (
                    <a
                      href={editingTrack.licenseFile.dataUrl}
                      download={editingTrack.licenseFile.name || 'license'}
                      className="text-xs text-emerald-300 hover:underline inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {editingTrack.licenseFile.name}
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Cover & Preview Audio */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Track Cover Image (Optional)
                </label>
                <label className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  Choose Image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const dataUrl = await readFileAsDataUrl(file);
                      updateTrack(editingTrack.id, {
                        coverImage: { name: file.name, dataUrl },
                      });
                    }}
                    className="hidden"
                  />
                </label>
                {editingTrack.coverImage?.name && (
                  <p className="text-[11px] text-zinc-400 mt-1 truncate">
                    {editingTrack.coverImage.name}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Preview Audio (MP3 / WAV)
                </label>
                <label className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5" />
                  Upload Audio
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const dataUrl = await readFileAsDataUrl(file);
                      updateTrack(editingTrack.id, {
                        audioFile: { name: file.name, dataUrl },
                      });
                    }}
                    className="hidden"
                  />
                </label>
                {editingTrack.audioFile?.name && (
                  <p className="text-[11px] text-zinc-400 mt-1 truncate">
                    {editingTrack.audioFile.name}
                  </p>
                )}
              </div>
            </div>

            {/* Lyrics */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs text-zinc-400">Lyrics</label>
                <button
                  type="button"
                  onClick={() => copyText(editingTrack.lyrics || '', `lyr-${editingTrack.id}`)}
                  className="text-xs text-amber-300 hover:underline inline-flex items-center gap-1"
                >
                  {copiedId === `lyr-${editingTrack.id}` ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Lyrics
                    </>
                  )}
                </button>
              </div>
              <textarea
                rows={6}
                value={editingTrack.lyrics || ''}
                onChange={(e) => updateTrack(editingTrack.id, { lyrics: e.target.value })}
                placeholder="Write lyrics here..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono leading-relaxed focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setEditingTrackId(null)}
                className="px-4 py-2 rounded-xl bg-amber-400 text-zinc-950 text-xs font-extrabold hover:bg-amber-300"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Preview Player Bar */}
      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-zinc-800 bg-zinc-950/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => {
                const fallbackTrack =
                  activePlayingTrack || Object.values(store.tracks)[0];
                if (fallbackTrack) togglePlayTrack(fallbackTrack);
              }}
              className="w-10 h-10 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center shrink-0 hover:bg-amber-300 transition"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </button>
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">
                {activePlayingTrack ? activePlayingTrack.title : 'Ready to Preview'}
              </p>
              <p className="text-[11px] text-zinc-400 truncate">
                {activePlayingTrack
                  ? activePlayingTrack.audioFile?.name ||
                    `Built-in Synth Preview (${activePlayingTrack.bpm || 140} BPM)`
                  : 'Select any track play button to preview'}
              </p>
            </div>
          </div>

          <div className="text-[11px] text-zinc-400 font-mono hidden sm:block">
            ROOM: {roomId}
          </div>
        </div>
      </div>
    </div>
  );
}
