import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { Volume2 } from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase.ts';
import {
  checkAllowlistForUser,
  createInviteCode,
  deleteVoiceSignalDoc,
  ensureAdminServerBootstrapped,
  isBootstrappedAdminEmail,
  joinAsAdmin,
  joinVoiceParticipant,
  joinWithAllowlist,
  leaveVoiceParticipant,
  postMessage,
  redeemInviteAndJoin,
  removeMessage,
  sendVoiceSignalDoc,
  setMemberOnline,
  toggleMemberBan,
  toggleMessageReaction,
  updateVoiceParticipant,
} from './services/chatService.ts';
import type {
  Attachment,
  ChatMessage,
  ReplyQuote,
  TextChannel,
  UserPublic,
  VoiceChannel,
  VoicePeer,
} from './shared/types.ts';
import { AuthView } from './components/AuthView.tsx';
import { ChannelSidebar } from './components/ChannelSidebar.tsx';
import { ChatArea } from './components/ChatArea.tsx';
import { VoiceStage } from './components/VoiceStage.tsx';
import type { PeerVideoStreams } from './components/VoiceStage.tsx';
import { MembersSidebar } from './components/MembersSidebar.tsx';
import { AdminModal } from './components/AdminModal.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';
import { LightboxModal } from './components/LightboxModal.tsx';
import { playTone } from './utils/audio.ts';
import { buildInviteUrl, fileToDataUrl } from './utils/format.ts';
import {
  buildSdpSignalPayload,
  classifyRemoteVideoStream,
  isPolitePeer,
  parseSdpSignalPayload,
} from './utils/voice.ts';
import type { StreamMeta } from './utils/voice.ts';

const STUN_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface PeerSession {
  pc: RTCPeerConnection;
  audioEls: Map<string, HTMLAudioElement>;
  iceQueue: RTCIceCandidate[];
  cameraSenders: RTCRtpSender[];
  screenSenders: RTCRtpSender[];
  remoteMeta: StreamMeta;
  makingOffer: boolean;
  ignoreOffer: boolean;
  needsOffer: boolean;
}

function mapMemberDoc(id: string, data: Record<string, unknown>, email?: string | null): UserPublic {
  const role = data.role === 'admin' ? 'admin' : 'member';
  return {
    id,
    username: String(data.username || 'Friend'),
    isAdmin: role === 'admin' || isBootstrappedAdminEmail(email),
    color: String(data.color || '#5865F2'),
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    statusText: String(data.statusText || ''),
    banned: Boolean(data.banned),
    online: Boolean(data.online),
    role,
    joinMethod:
      data.joinMethod === 'admin' || data.joinMethod === 'invite' || data.joinMethod === 'allowlist'
        ? data.joinMethod
        : undefined,
    joinRef: typeof data.joinRef === 'string' ? data.joinRef : undefined,
  };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [memberChecked, setMemberChecked] = useState(false);
  const [isJoiningAuto, setIsJoiningAuto] = useState(false);
  const [isBanned, setIsBanned] = useState(false);

  const [serverName, setServerName] = useState('SahbiCord');
  const [initialInviteCode] = useState<string>(() => {
    const code = new URLSearchParams(window.location.search).get('invite');
    return code ? code.trim().toUpperCase() : '';
  });

  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [channels, setChannels] = useState<TextChannel[]>([]);
  const [voiceChannels, setVoiceChannels] = useState<VoiceChannel[]>([]);
  const [voiceRooms, setVoiceRooms] = useState<Record<string, VoicePeer[]>>({});
  const [messages, setMessages] = useState<Record<string, ChatMessage[]>>({});
  const [members, setMembers] = useState<UserPublic[]>([]);
  const [currentChannel, setCurrentChannel] = useState('general');
  const [activeView, setActiveView] = useState<'chat' | 'voice'>('chat');
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [typingByChannel, setTypingByChannel] = useState<Record<string, string[]>>({});

  // Voice, Video & Screen-share state
  const [currentVoiceRoom, setCurrentVoiceRoom] = useState<string | null>(null);
  const [currentVoiceRoomName, setCurrentVoiceRoomName] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isVideoOn, setIsVideoOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, PeerVideoStreams>>({});
  const [voiceAlert, setVoiceAlert] = useState('');

  // Modals & mobile drawers
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const autoJoinAttemptedRef = useRef<string | null>(null);
  const currentChannelRef = useRef(currentChannel);
  const currentUserRef = useRef<UserPublic | null>(currentUser);
  const currentVoiceRoomRef = useRef<string | null>(currentVoiceRoom);
  const voiceRoomsRef = useRef<Record<string, VoicePeer[]>>(voiceRooms);
  const localAudioStreamRef = useRef<MediaStream | null>(null);
  const localCameraStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, PeerSession>>(new Map());
  const isDeafenedRef = useRef(isDeafened);
  const isMutedRef = useRef(isMuted);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const lastSpeakingRef = useRef(false);
  const initialMessagesLoadedRef = useRef<Set<string>>(new Set());

  currentChannelRef.current = currentChannel;
  currentUserRef.current = currentUser;
  currentVoiceRoomRef.current = currentVoiceRoom;
  voiceRoomsRef.current = voiceRooms;
  isDeafenedRef.current = isDeafened;
  isMutedRef.current = isMuted;

  const getLocalStreamMeta = useCallback((): StreamMeta => {
    return {
      cameraStreamId: localCameraStreamRef.current?.id || null,
      screenStreamId: localScreenStreamRef.current?.id || null,
    };
  }, []);

  const sendOfferToPeer = useCallback(
    async (roomId: string, myUid: string, remoteUid: string, session: PeerSession) => {
      if (session.makingOffer || session.pc.signalingState !== 'stable') {
        session.needsOffer = true;
        return;
      }
      session.needsOffer = false;
      try {
        session.makingOffer = true;
        const offer = await session.pc.createOffer();
        if (session.pc.signalingState !== 'stable') {
          session.needsOffer = true;
          return;
        }
        await session.pc.setLocalDescription(offer);
        if (session.pc.localDescription) {
          await sendVoiceSignalDoc(
            roomId,
            myUid,
            remoteUid,
            'offer',
            buildSdpSignalPayload(session.pc.localDescription.toJSON(), getLocalStreamMeta()),
          );
        }
      } catch (err) {
        console.error('Error creating WebRTC offer:', err);
      } finally {
        session.makingOffer = false;
      }
    },
    [getLocalStreamMeta],
  );

  const closePeer = useCallback((peerUid: string) => {
    const peer = peersRef.current.get(peerUid);
    if (!peer) return;
    peer.pc.close();
    for (const audioEl of peer.audioEls.values()) {
      audioEl.srcObject = null;
      audioEl.remove();
    }
    peer.audioEls.clear();
    peersRef.current.delete(peerUid);
    setRemoteStreams((prev) => {
      if (!(peerUid in prev)) return prev;
      const next = { ...prev };
      delete next[peerUid];
      return next;
    });
  }, []);

  const cleanupVoice = useCallback(
    (removeParticipantDoc: boolean) => {
      const activeRoom = currentVoiceRoomRef.current;
      const uid = currentUserRef.current?.id;

      for (const peerUid of Array.from(peersRef.current.keys())) {
        closePeer(peerUid);
      }
      if (localAudioStreamRef.current) {
        localAudioStreamRef.current.getTracks().forEach((t) => t.stop());
        localAudioStreamRef.current = null;
      }
      if (localCameraStreamRef.current) {
        localCameraStreamRef.current.getTracks().forEach((t) => t.stop());
        localCameraStreamRef.current = null;
      }
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
        localScreenStreamRef.current = null;
      }
      if (speakingTimerRef.current) {
        window.clearInterval(speakingTimerRef.current);
        speakingTimerRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      lastSpeakingRef.current = false;
      setCurrentVoiceRoom(null);
      setCurrentVoiceRoomName('');
      setIsMuted(false);
      setIsDeafened(false);
      setIsVideoOn(false);
      setIsScreenSharing(false);
      setLocalCameraStream(null);
      setLocalScreenStream(null);
      setRemoteStreams({});
      setActiveView('chat');

      if (removeParticipantDoc && activeRoom && uid) {
        void leaveVoiceParticipant(activeRoom, uid);
      }
    },
    [closePeer],
  );

  // 1. Firebase Auth state listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      setAuthError('');
      if (!user) {
        autoJoinAttemptedRef.current = null;
        cleanupVoice(false);
        setCurrentUser(null);
        setMemberChecked(false);
        setIsBanned(false);
        setIsJoiningAuto(false);
        setChannels([]);
        setVoiceChannels([]);
        setVoiceRooms({});
        setMessages({});
        setMembers([]);
        setUnreadCounts({});
        setTypingByChannel({});
      }
    });
    return () => unsubscribe();
  }, [cleanupVoice]);

  // 2. Member doc listener & automatic admin/allowlist provisioning
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) {
      setMemberChecked(true);
      return;
    }

    setMemberChecked(false);
    const memberRef = doc(db, 'members', firebaseUser.uid);

    const unsubscribe = onSnapshot(
      memberRef,
      (snap) => {
        setMemberChecked(true);
        if (snap.exists()) {
          const mapped = mapMemberDoc(
            snap.id,
            snap.data() as Record<string, unknown>,
            firebaseUser.email,
          );
          if (mapped.banned) {
            cleanupVoice(true);
            setIsBanned(true);
            setCurrentUser(null);
            setIsJoiningAuto(false);
            return;
          }
          setIsBanned(false);
          setCurrentUser(mapped);
          setIsJoiningAuto(false);
          if (window.location.search.includes('invite=')) {
            window.history.replaceState({}, '', '/');
          }
          return;
        }

        // Not yet a member — attempt bootstrapped admin or Gmail allowlist auto-join once
        setCurrentUser(null);
        if (autoJoinAttemptedRef.current === firebaseUser.uid) {
          return;
        }
        autoJoinAttemptedRef.current = firebaseUser.uid;
        setIsJoiningAuto(true);

        (async () => {
          try {
            if (isBootstrappedAdminEmail(firebaseUser.email)) {
              await ensureAdminServerBootstrapped(firebaseUser);
              await joinAsAdmin(firebaseUser);
              return;
            }
            if (firebaseUser.email) {
              const entry = await checkAllowlistForUser(firebaseUser.email);
              if (entry) {
                await joinWithAllowlist(firebaseUser, entry.id);
                return;
              }
            }
          } catch (err) {
            console.error('Auto-join check error:', err);
          } finally {
            setIsJoiningAuto(false);
          }
        })();
      },
      (err) => {
        setMemberChecked(true);
        setIsJoiningAuto(false);
        handleFirestoreError(err, OperationType.GET, `members/${firebaseUser.uid}`);
      },
    );

    return () => unsubscribe();
  }, [authReady, firebaseUser, cleanupVoice]);

  const activeMember = Boolean(
    authReady && firebaseUser?.emailVerified && currentUser && !currentUser.banned,
  );
  const currentUid = currentUser?.id || null;

  // 3. Server metadata, channels, members & presence (strictly gated on activeMember)
  useEffect(() => {
    if (!activeMember || !currentUid) return;

    void setMemberOnline(currentUid, true);
    const handleUnload = () => {
      void setMemberOnline(currentUid, false);
      if (currentVoiceRoomRef.current) {
        void leaveVoiceParticipant(currentVoiceRoomRef.current, currentUid);
      }
    };
    window.addEventListener('beforeunload', handleUnload);

    const unsubMeta = onSnapshot(
      doc(db, 'meta', 'server'),
      (snap) => {
        if (snap.exists()) {
          const name = String(snap.data().name || 'SahbiCord');
          setServerName(name);
          document.title = name;
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'meta/server'),
    );

    const channelsQuery = query(collection(db, 'channels'), limit(50));
    const unsubChannels = onSnapshot(
      channelsQuery,
      (snap) => {
        const textList: Array<TextChannel & { createdAt: number }> = [];
        const voiceList: Array<VoiceChannel & { createdAt: number }> = [];

        for (const d of snap.docs) {
          const data = d.data();
          const createdAt = data.createdAt?.toMillis?.() || 0;
          if (data.type === 'voice') {
            voiceList.push({
              id: d.id,
              name: String(data.name || d.id),
              createdAt,
            });
          } else {
            textList.push({
              id: d.id,
              name: String(data.name || d.id),
              topic: typeof data.topic === 'string' ? data.topic : '',
              createdAt,
            });
          }
        }

        textList.sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));
        voiceList.sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));

        setChannels(textList.map(({ id, name, topic }) => ({ id, name, topic })));
        setVoiceChannels(voiceList.map(({ id, name }) => ({ id, name })));

        if (
          textList.length > 0 &&
          !textList.some((c) => c.id === currentChannelRef.current)
        ) {
          setCurrentChannel(textList[0].id);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'channels'),
    );

    const membersQuery = query(collection(db, 'members'), limit(100));
    const unsubMembers = onSnapshot(
      membersQuery,
      (snap) => {
        const list = snap.docs.map((d) =>
          mapMemberDoc(d.id, d.data() as Record<string, unknown>),
        );
        list.sort((a, b) => a.username.localeCompare(b.username));
        setMembers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'members'),
    );

    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      unsubMeta();
      unsubChannels();
      unsubMembers();
    };
  }, [activeMember, currentUid]);

  // 4. Active channel messages listener
  useEffect(() => {
    if (!activeMember || !currentChannel) return;

    const path = `channels/${currentChannel}/messages`;
    const msgQuery = query(
      collection(db, 'channels', currentChannel, 'messages'),
      orderBy('timestamp', 'asc'),
      limitToLast(100),
    );

    const unsubscribe = onSnapshot(
      msgQuery,
      (snap) => {
        const list: ChatMessage[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            channelId: String(data.channelId || currentChannel),
            userId: String(data.userId || ''),
            username: String(data.username || 'Friend'),
            color: String(data.color || '#5865F2'),
            avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
            isAdmin: Boolean(data.isAdmin),
            text: String(data.text || ''),
            attachment: (data.attachment as Attachment | null) || null,
            replyTo: (data.replyTo as ReplyQuote | null) || null,
            reactions:
              data.reactions && typeof data.reactions === 'object'
                ? (data.reactions as Record<string, string[]>)
                : {},
            timestamp: data.timestamp?.toMillis?.() || Date.now(),
          };
        });

        setMessages((prev) => ({ ...prev, [currentChannel]: list }));

        if (initialMessagesLoadedRef.current.has(currentChannel)) {
          const hasNewForeign = snap.docChanges().some((chg) => {
            if (chg.type !== 'added') return false;
            const d = chg.doc.data();
            return d.userId !== currentUserRef.current?.id;
          });
          if (hasNewForeign && document.hidden) {
            playTone(660, 0.08);
          }
        } else {
          initialMessagesLoadedRef.current.add(currentChannel);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path),
    );

    return () => unsubscribe();
  }, [activeMember, currentChannel]);

  // 5. Ephemeral typing indicator via Socket.IO
  useEffect(() => {
    if (!activeMember) return;

    const socket = io();
    socketRef.current = socket;

    socket.on(
      'user_typing',
      (payload: { channelId: string; username: string; isTyping: boolean }) => {
        if (!payload?.channelId || !payload?.username) return;
        if (payload.username === currentUserRef.current?.username) return;
        setTypingByChannel((prev) => {
          const current = new Set(prev[payload.channelId] || []);
          if (payload.isTyping) current.add(payload.username);
          else current.delete(payload.username);
          return { ...prev, [payload.channelId]: Array.from(current) };
        });
      },
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [activeMember]);

  // 6. Voice room participants listeners
  const voiceChannelIdsKey = voiceChannels.map((vc) => vc.id).join(',');
  useEffect(() => {
    if (!activeMember || !voiceChannelIdsKey) return;

    const ids = voiceChannelIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((vcId) => {
      const path = `voiceRooms/${vcId}/participants`;
      const q = query(collection(db, 'voiceRooms', vcId, 'participants'), limit(30));
      return onSnapshot(
        q,
        (snap) => {
          const peers: VoicePeer[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              socketId: d.id,
              userId: String(data.uid || d.id),
              username: String(data.username || 'Friend'),
              color: String(data.color || '#5865F2'),
              avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
              muted: Boolean(data.muted),
              deafened: Boolean(data.deafened),
              speaking: Boolean(data.speaking),
              videoOn: Boolean(data.videoOn),
              screenSharing: Boolean(data.screenSharing),
            };
          });
          setVoiceRooms((prev) => ({ ...prev, [vcId]: peers }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, path),
      );
    });

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [activeMember, voiceChannelIdsKey]);

  // Helper to clear stale remote video streams when a peer turns camera or screen share off
  useEffect(() => {
    if (!currentVoiceRoom) return;
    const roomPeers = voiceRooms[currentVoiceRoom] || [];
    const peerById = new Map(roomPeers.map((p) => [p.userId, p]));

    setRemoteStreams((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [uid, streams] of Object.entries(prev)) {
        const peer = peerById.get(uid);
        if (!peer) {
          delete next[uid];
          changed = true;
          continue;
        }
        const clearCam = !peer.videoOn && streams.camera !== null;
        const clearScreen = !peer.screenSharing && streams.screen !== null;
        if (clearCam || clearScreen) {
          next[uid] = {
            camera: clearCam ? null : streams.camera,
            screen: clearScreen ? null : streams.screen,
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [currentVoiceRoom, voiceRooms]);

  // Helper to create WebRTC peer connection signaled via Firestore
  const createPeerConnection = useCallback(
    async (roomId: string, myUid: string, remoteUid: string, isInitiator: boolean) => {
      const existing = peersRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection(STUN_CONFIG);
      const session: PeerSession = {
        pc,
        audioEls: new Map(),
        iceQueue: [],
        cameraSenders: [],
        screenSenders: [],
        remoteMeta: { cameraStreamId: null, screenStreamId: null },
        makingOffer: false,
        ignoreOffer: false,
        needsOffer: false,
      };
      peersRef.current.set(remoteUid, session);

      // Attach local audio, camera, and screen streams if active
      if (localAudioStreamRef.current) {
        localAudioStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localAudioStreamRef.current!);
        });
      }
      if (localCameraStreamRef.current) {
        localCameraStreamRef.current.getTracks().forEach((track) => {
          const sender = pc.addTrack(track, localCameraStreamRef.current!);
          session.cameraSenders.push(sender);
        });
      }
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((track) => {
          const sender = pc.addTrack(track, localScreenStreamRef.current!);
          session.screenSenders.push(sender);
        });
      }

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (!stream) return;

        if (event.track.kind === 'audio') {
          let audioEl = session.audioEls.get(stream.id);
          if (!audioEl) {
            audioEl = document.createElement('audio');
            audioEl.autoplay = true;
            audioEl.muted = isDeafenedRef.current;
            document.body.appendChild(audioEl);
            session.audioEls.set(stream.id, audioEl);
          }
          audioEl.srcObject = stream;
          event.track.onended = () => {
            const el = session.audioEls.get(stream.id);
            if (el) {
              el.srcObject = null;
              el.remove();
              session.audioEls.delete(stream.id);
            }
          };
          return;
        }

        if (event.track.kind === 'video') {
          const peerState = (voiceRoomsRef.current[roomId] || []).find(
            (p) => p.userId === remoteUid,
          );
          const kind = classifyRemoteVideoStream(
            stream.id,
            session.remoteMeta,
            Boolean(peerState?.screenSharing),
            Boolean(peerState?.videoOn),
          );
          setRemoteStreams((prev) => ({
            ...prev,
            [remoteUid]: {
              camera: kind === 'camera' ? stream : prev[remoteUid]?.camera || null,
              screen: kind === 'screen' ? stream : prev[remoteUid]?.screen || null,
            },
          }));
          event.track.onended = () => {
            setRemoteStreams((prev) => {
              const cur = prev[remoteUid];
              if (!cur) return prev;
              return {
                ...prev,
                [remoteUid]: {
                  camera: cur.camera?.id === stream.id ? null : cur.camera,
                  screen: cur.screen?.id === stream.id ? null : cur.screen,
                },
              };
            });
          };
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendVoiceSignalDoc(roomId, myUid, remoteUid, 'candidate', event.candidate.toJSON());
        }
      };

      if (isInitiator) {
        await sendOfferToPeer(roomId, myUid, remoteUid, session);
      }
      return session;
    },
    [sendOfferToPeer],
  );

  // 7. Reconcile peer connections in active voice room (deterministic initial offerer: myUid > remoteUid)
  useEffect(() => {
    if (!activeMember || !currentVoiceRoom || !currentUid) return;

    const roomPeers = voiceRooms[currentVoiceRoom] || [];
    const activePeerIds = new Set(roomPeers.map((p) => p.userId).filter((id) => id !== currentUid));

    for (const peerUid of Array.from(peersRef.current.keys())) {
      if (!activePeerIds.has(peerUid)) {
        closePeer(peerUid);
      }
    }

    for (const remoteUid of activePeerIds) {
      if (!peersRef.current.has(remoteUid) && currentUid > remoteUid) {
        void createPeerConnection(currentVoiceRoom, currentUid, remoteUid, true);
      }
    }
  }, [activeMember, currentVoiceRoom, currentUid, voiceRooms, closePeer, createPeerConnection]);

  // 8. Firestore WebRTC signal inbox listener (Perfect Negotiation for glare-free camera/screen toggling)
  useEffect(() => {
    if (!activeMember || !currentVoiceRoom || !currentUid) return;

    const path = `voiceRooms/${currentVoiceRoom}/signals`;
    const q = query(
      collection(db, 'voiceRooms', currentVoiceRoom, 'signals'),
      where('toUid', '==', currentUid),
      limit(50),
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          const sigId = change.doc.id;
          const data = change.doc.data();
          const fromUid = String(data.fromUid || '');
          const type = String(data.type || '');
          const rawPayload = String(data.payload || '');

          void deleteVoiceSignalDoc(currentVoiceRoom, sigId);

          if (!fromUid || fromUid === currentUid || !rawPayload) continue;

          (async () => {
            try {
              if (type === 'offer' || type === 'answer') {
                const parsedSdp = parseSdpSignalPayload(rawPayload);
                if (!parsedSdp) return;

                const session =
                  type === 'offer'
                    ? await createPeerConnection(currentVoiceRoom, currentUid, fromUid, false)
                    : peersRef.current.get(fromUid);
                if (!session) return;

                // Update remote camera/screen stream IDs before setting remote description
                if (parsedSdp.meta.cameraStreamId || parsedSdp.meta.screenStreamId) {
                  session.remoteMeta = parsedSdp.meta;
                }

                if (type === 'offer') {
                  const polite = isPolitePeer(currentUid, fromUid);
                  const offerCollision =
                    session.makingOffer || session.pc.signalingState !== 'stable';
                  session.ignoreOffer = !polite && offerCollision;
                  if (session.ignoreOffer) return;
                }

                await session.pc.setRemoteDescription(new RTCSessionDescription(parsedSdp.sdp));
                while (session.iceQueue.length > 0) {
                  const c = session.iceQueue.shift()!;
                  await session.pc.addIceCandidate(c).catch(() => {});
                }

                if (type === 'offer') {
                  const answer = await session.pc.createAnswer();
                  await session.pc.setLocalDescription(answer);
                  if (session.pc.localDescription) {
                    await sendVoiceSignalDoc(
                      currentVoiceRoom,
                      currentUid,
                      fromUid,
                      'answer',
                      buildSdpSignalPayload(
                        session.pc.localDescription.toJSON(),
                        getLocalStreamMeta(),
                      ),
                    );
                  }
                }

                if (session.needsOffer && session.pc.signalingState === 'stable') {
                  void sendOfferToPeer(currentVoiceRoom, currentUid, fromUid, session);
                }
              } else if (type === 'candidate') {
                let candidateData: RTCIceCandidateInit;
                try {
                  candidateData = JSON.parse(rawPayload);
                } catch {
                  return;
                }
                const session = peersRef.current.get(fromUid);
                if (!session || session.ignoreOffer) return;
                const ice = new RTCIceCandidate(candidateData);
                if (session.pc.remoteDescription) {
                  await session.pc.addIceCandidate(ice).catch(() => {});
                } else {
                  session.iceQueue.push(ice);
                }
              }
            } catch (err) {
              console.error('Voice signal handling error:', err);
            }
          })();
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path),
    );

    return () => unsubscribe();
  }, [
    activeMember,
    currentVoiceRoom,
    currentUid,
    createPeerConnection,
    getLocalStreamMeta,
    sendOfferToPeer,
  ]);

  async function handleGoogleSignIn() {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthError('Popup was blocked by your browser. Please allow popups and try again.');
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in was canceled. Try again when ready.');
      } else {
        setAuthError('Google sign-in failed. Please try again.');
      }
    }
  }

  async function handleRedeemInvite(
    code: string,
    displayName: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!firebaseUser) {
      return { ok: false, error: 'Please sign in with Google first.' };
    }
    const res = await redeemInviteAndJoin(firebaseUser, code, displayName);
    if (res.ok && window.location.search.includes('invite=')) {
      window.history.replaceState({}, '', '/');
    }
    return res;
  }

  async function handleRetryAllowlist(): Promise<boolean> {
    if (!firebaseUser || !firebaseUser.email) return false;
    try {
      const entry = await checkAllowlistForUser(firebaseUser.email);
      if (entry) {
        await joinWithAllowlist(firebaseUser, entry.id);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  async function handleLogout() {
    cleanupVoice(true);
    if (currentUser) {
      await setMemberOnline(currentUser.id, false);
    }
    await signOut(auth);
  }

  function handleSelectChannel(id: string) {
    setCurrentChannel(id);
    setActiveView('chat');
    setUnreadCounts((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setLeftDrawerOpen(false);
  }

  async function handleJoinVoice(roomId: string, roomName: string) {
    if (!currentUser) return;
    if (currentVoiceRoom === roomId) {
      setActiveView('voice');
      setLeftDrawerOpen(false);
      return;
    }
    setVoiceAlert('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceAlert('Voice chat requires HTTPS or localhost microphone access.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setVoiceAlert('Microphone permission is required to join voice channels.');
      return;
    }

    if (currentVoiceRoom) cleanupVoice(true);

    localAudioStreamRef.current = stream;
    setCurrentVoiceRoom(roomId);
    setCurrentVoiceRoomName(roomName);
    setIsMuted(false);
    setIsDeafened(false);
    setActiveView('voice');
    setLeftDrawerOpen(false);
    playTone(520, 0.09);

    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        const ctx = new AudioContextCtor();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        speakingTimerRef.current = window.setInterval(() => {
          analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length;
          const speaking = !isMutedRef.current && avg > 14;
          if (speaking !== lastSpeakingRef.current) {
            lastSpeakingRef.current = speaking;
            void updateVoiceParticipant(roomId, currentUser.id, { speaking });
          }
        }, 250);
      }
    } catch {
      // Speaking detection optional
    }

    await joinVoiceParticipant(roomId, currentUser);
  }

  function handleLeaveVoice() {
    cleanupVoice(true);
    playTone(340, 0.09);
  }

  function handleToggleMute() {
    if (!currentUser || !currentVoiceRoom) return;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    localAudioStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    void updateVoiceParticipant(currentVoiceRoom, currentUser.id, {
      muted: nextMuted,
      speaking: false,
    });
  }

  function handleToggleDeafen() {
    if (!currentUser || !currentVoiceRoom) return;
    const nextDeaf = !isDeafened;
    let nextMuted = isMuted;
    if (nextDeaf && !isMuted) {
      nextMuted = true;
      setIsMuted(true);
      localAudioStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
    }
    setIsDeafened(nextDeaf);
    for (const peer of peersRef.current.values()) {
      for (const audioEl of peer.audioEls.values()) {
        audioEl.muted = nextDeaf;
      }
    }
    void updateVoiceParticipant(currentVoiceRoom, currentUser.id, {
      muted: nextMuted,
      deafened: nextDeaf,
      speaking: false,
    });
  }

  const stopCamera = useCallback(async () => {
    const roomId = currentVoiceRoomRef.current;
    const uid = currentUserRef.current?.id;

    if (localCameraStreamRef.current) {
      localCameraStreamRef.current.getTracks().forEach((t) => t.stop());
      localCameraStreamRef.current = null;
    }
    setLocalCameraStream(null);
    setIsVideoOn(false);

    if (roomId && uid) {
      for (const [remoteUid, session] of peersRef.current.entries()) {
        for (const sender of session.cameraSenders) {
          try {
            session.pc.removeTrack(sender);
          } catch {
            // Already removed
          }
        }
        session.cameraSenders = [];
        void sendOfferToPeer(roomId, uid, remoteUid, session);
      }
      await updateVoiceParticipant(roomId, uid, { videoOn: false });
    }
  }, [sendOfferToPeer]);

  const stopScreenShare = useCallback(async () => {
    const roomId = currentVoiceRoomRef.current;
    const uid = currentUserRef.current?.id;

    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
    }
    setLocalScreenStream(null);
    setIsScreenSharing(false);

    if (roomId && uid) {
      for (const [remoteUid, session] of peersRef.current.entries()) {
        for (const sender of session.screenSenders) {
          try {
            session.pc.removeTrack(sender);
          } catch {
            // Already removed
          }
        }
        session.screenSenders = [];
        void sendOfferToPeer(roomId, uid, remoteUid, session);
      }
      await updateVoiceParticipant(roomId, uid, { screenSharing: false });
    }
  }, [sendOfferToPeer]);

  async function handleToggleVideo() {
    if (!currentUser || !currentVoiceRoom) return;
    setVoiceAlert('');

    if (isVideoOn) {
      await stopCamera();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceAlert('Camera access requires HTTPS or localhost.');
      return;
    }

    let camStream: MediaStream;
    try {
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch {
      setVoiceAlert('Camera permission was denied or no camera was found.');
      return;
    }

    localCameraStreamRef.current = camStream;
    setLocalCameraStream(camStream);
    setIsVideoOn(true);
    setActiveView('voice');

    const videoTrack = camStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        void stopCamera();
      };
    }

    for (const [remoteUid, session] of peersRef.current.entries()) {
      camStream.getTracks().forEach((track) => {
        const sender = session.pc.addTrack(track, camStream);
        session.cameraSenders.push(sender);
      });
      void sendOfferToPeer(currentVoiceRoom, currentUser.id, remoteUid, session);
    }

    await updateVoiceParticipant(currentVoiceRoom, currentUser.id, { videoOn: true });
  }

  async function handleToggleScreenShare() {
    if (!currentUser || !currentVoiceRoom) return;
    setVoiceAlert('');

    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setVoiceAlert('Screen sharing is not supported on this browser or device.');
      return;
    }

    let screenStream: MediaStream;
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: true,
      });
    } catch {
      setVoiceAlert('Screen sharing was canceled or blocked by the browser.');
      return;
    }

    localScreenStreamRef.current = screenStream;
    setLocalScreenStream(screenStream);
    setIsScreenSharing(true);
    setActiveView('voice');

    const videoTrack = screenStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        void stopScreenShare();
      };
    }

    for (const [remoteUid, session] of peersRef.current.entries()) {
      screenStream.getTracks().forEach((track) => {
        const sender = session.pc.addTrack(track, screenStream);
        session.screenSenders.push(sender);
      });
      void sendOfferToPeer(currentVoiceRoom, currentUser.id, remoteUid, session);
    }

    await updateVoiceParticipant(currentVoiceRoom, currentUser.id, { screenSharing: true });
  }

  async function handleSendMessage(text: string, replyTo: ReplyQuote | null) {
    if (!currentUser) return;
    await postMessage({
      channelId: currentChannel,
      user: currentUser,
      text,
      replyTo,
    });
  }

  async function handleUploadFile(file: File, caption: string, replyTo: ReplyQuote | null) {
    if (!currentUser || !firebaseUser) return;
    const idToken = await firebaseUser.getIdToken();
    const dataUrl = await fileToDataUrl(file);
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ filename: file.name || 'image.png', dataUrl }),
    });
    const data = (await res.json()) as Attachment & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Upload failed.');
    }
    await postMessage({
      channelId: currentChannel,
      user: currentUser,
      text: caption,
      attachment: data,
      replyTo,
    });
  }

  async function handleQuickInvite() {
    if (!currentUser?.isAdmin) return;
    const invite = await createInviteCode(currentUser.id);
    const link = buildInviteUrl(window.location.origin, invite.code);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  }

  async function handleToggleBan(userId: string) {
    if (!currentUser?.isAdmin) return;
    const target = members.find((m) => m.id === userId);
    if (!target || target.id === currentUser.id) return;
    await toggleMemberBan(target.id, target.banned);
  }

  if (!authReady || (firebaseUser?.emailVerified && !memberChecked)) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#1E1F22] text-sm text-[#949BA4]">
        Loading {serverName}...
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified || isBanned || !currentUser) {
    return (
      <AuthView
        serverName={serverName}
        initialInviteCode={initialInviteCode}
        firebaseUser={firebaseUser}
        authError={authError}
        isBanned={isBanned}
        isJoiningAuto={isJoiningAuto}
        onGoogleSignIn={handleGoogleSignIn}
        onRedeemInvite={handleRedeemInvite}
        onRetryAllowlist={handleRetryAllowlist}
        onSignOut={handleLogout}
      />
    );
  }

  const activeChannelObj = channels.find((c) => c.id === currentChannel) || channels[0];
  const onlineCount = members.filter((m) => m.online && !m.banned).length;
  const activeVoicePeers = currentVoiceRoom ? voiceRooms[currentVoiceRoom] || [] : [];

  return (
    <div className="relative flex h-dvh w-screen overflow-hidden bg-[#313338] text-[#DBDEE1]">
      {/* Mobile drawer backdrop */}
      {leftDrawerOpen || rightDrawerOpen ? (
        <div
          aria-hidden="true"
          onClick={() => {
            setLeftDrawerOpen(false);
            setRightDrawerOpen(false);
          }}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      ) : null}

      <ChannelSidebar
        serverName={serverName}
        currentUser={currentUser}
        channels={channels}
        voiceChannels={voiceChannels}
        voiceRooms={voiceRooms}
        unreadCounts={unreadCounts}
        currentChannel={currentChannel}
        currentVoiceRoom={currentVoiceRoom}
        currentVoiceRoomName={currentVoiceRoomName}
        isMuted={isMuted}
        isDeafened={isDeafened}
        isVideoOn={isVideoOn}
        isScreenSharing={isScreenSharing}
        activeView={activeView}
        mobileOpen={leftDrawerOpen}
        copiedInvite={copiedInvite}
        onCloseMobile={() => setLeftDrawerOpen(false)}
        onSelectChannel={handleSelectChannel}
        onJoinVoice={handleJoinVoice}
        onOpenStage={() => {
          setActiveView('voice');
          setLeftDrawerOpen(false);
        }}
        onLeaveVoice={handleLeaveVoice}
        onToggleMute={handleToggleMute}
        onToggleDeafen={handleToggleDeafen}
        onToggleVideo={handleToggleVideo}
        onToggleScreenShare={handleToggleScreenShare}
        onQuickInvite={handleQuickInvite}
        onOpenAdmin={() => setAdminModalOpen(true)}
        onOpenProfile={() => setProfileModalOpen(true)}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {voiceAlert ? (
          <div
            role="status"
            className="flex items-center justify-between border-b border-[#DA373C]/40 bg-[#DA373C]/15 px-4 py-2 text-xs text-[#FF9EA1]"
          >
            <span>{voiceAlert}</span>
            <button
              type="button"
              onClick={() => setVoiceAlert('')}
              className="font-semibold text-white hover:underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {currentVoiceRoom && activeView === 'chat' ? (
          <div className="flex shrink-0 items-center justify-between border-b border-[#23A559]/25 bg-[#23A559]/10 px-4 py-1.5 text-xs">
            <span className="flex items-center gap-2 truncate text-[#B8F2CE]">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#23A559]" />
              <span className="truncate">
                Connected to <strong>{currentVoiceRoomName}</strong>
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActiveView('voice')}
              className="shrink-0 rounded bg-[#23A559] px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#1E8E4B]"
            >
              Open Stage
            </button>
          </div>
        ) : null}

        {currentVoiceRoom && activeView === 'voice' ? (
          <VoiceStage
            roomName={currentVoiceRoomName}
            currentUser={currentUser}
            peers={activeVoicePeers}
            activeTextChannelName={activeChannelObj?.name || 'general'}
            localCameraStream={localCameraStream}
            localScreenStream={localScreenStream}
            remoteStreams={remoteStreams}
            isMuted={isMuted}
            isDeafened={isDeafened}
            isVideoOn={isVideoOn}
            isScreenSharing={isScreenSharing}
            onOpenLeftDrawer={() => {
              setLeftDrawerOpen(true);
              setRightDrawerOpen(false);
            }}
            onOpenRightDrawer={() => {
              setRightDrawerOpen(true);
              setLeftDrawerOpen(false);
            }}
            onOpenChat={() => setActiveView('chat')}
            onToggleMute={handleToggleMute}
            onToggleDeafen={handleToggleDeafen}
            onToggleVideo={handleToggleVideo}
            onToggleScreenShare={handleToggleScreenShare}
            onLeaveVoice={handleLeaveVoice}
          />
        ) : (
          <ChatArea
            channel={activeChannelObj}
            currentUser={currentUser}
            messages={messages[currentChannel] || []}
            typingNames={typingByChannel[currentChannel] || []}
            onlineCount={onlineCount}
            onOpenLeftDrawer={() => {
              setLeftDrawerOpen(true);
              setRightDrawerOpen(false);
            }}
            onOpenRightDrawer={() => {
              setRightDrawerOpen(true);
              setLeftDrawerOpen(false);
            }}
            onSendMessage={handleSendMessage}
            onUploadFile={handleUploadFile}
            onToggleReaction={(messageId, emoji) => {
              const msg = (messages[currentChannel] || []).find((m) => m.id === messageId);
              if (!msg) return;
              void toggleMessageReaction(
                currentChannel,
                messageId,
                msg.reactions,
                currentUser.id,
                emoji,
              );
            }}
            onDeleteMessage={(messageId) => {
              void removeMessage(currentChannel, messageId);
            }}
            onTyping={(isTyping) =>
              socketRef.current?.emit('typing', {
                channelId: currentChannel,
                username: currentUser.username,
                isTyping,
              })
            }
            onOpenLightbox={setLightboxUrl}
          />
        )}
      </div>

      <MembersSidebar
        members={members}
        currentUser={currentUser}
        mobileOpen={rightDrawerOpen}
        onCloseMobile={() => setRightDrawerOpen(false)}
        onToggleBan={handleToggleBan}
      />

      <AdminModal
        open={adminModalOpen}
        currentUser={currentUser}
        serverName={serverName}
        channels={channels}
        voiceChannels={voiceChannels}
        onClose={() => setAdminModalOpen(false)}
      />

      <ProfileModal
        open={profileModalOpen}
        currentUser={currentUser}
        onClose={() => setProfileModalOpen(false)}
      />

      <LightboxModal imageUrl={lightboxUrl} onClose={() => setLightboxUrl(null)} />
    </div>
  );
}
