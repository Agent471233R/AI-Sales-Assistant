
import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { SessionStatus, TranscriptMessage, CoachAdvice, ProductContext, CustomerContext } from './types';
import { createBlob, decodeAudioData, decode } from './services/audioService';
import AdviceCard from './components/AdviceCard';
import { User, ShoppingBag, Ticket, History, ChevronDown, Mic, Zap, Cpu, Settings2 } from 'lucide-react';

const MOCK_CUSTOMERS: CustomerContext[] = [
  {
    id: '1',
    name: 'Sarah Chen',
    company: 'SkyBound Logistics',
    history: {
      purchaseHistory: ['Basic Drone Package (2023)', 'Maintenance Plan B'],
      supportTickets: [
        { id: 'TK-102', subject: 'Sensor Calibration', status: 'resolved', summary: 'Resolved within 2 hours by updating firmware.' }
      ],
      pastInteractions: 'Very interested in scaling. Complained about competitor lag in Q4.'
    }
  },
  {
    id: '2',
    name: 'Marcus Thorne',
    company: 'Urban Air Solutions',
    history: {
      purchaseHistory: ['None (New Prospect)'],
      supportTickets: [],
      pastInteractions: 'Attended Webinar on AI Automation. Hesitant about upfront costs.'
    }
  }
];

const App: React.FC = () => {
  const [status, setStatus] = useState<SessionStatus>(SessionStatus.IDLE);
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [adviceList, setAdviceList] = useState<CoachAdvice[]>([]);
  const [currentLiveAdvice, setCurrentLiveAdvice] = useState<string>('');
  const [isClientSpeaking, setIsClientSpeaking] = useState(false);
  
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerContext>(MOCK_CUSTOMERS[0]);
  const [product, setProduct] = useState<ProductContext>({
    name: 'AutoFlow Enterprise',
    usp: 'Zero-latency workflow automation with predictive logic',
    price: '$12,000 / year per seat',
    competitors: 'Legacy SAP, Oracle NetSuite, manual spreadsheets',
    deploymentOptions: 'Multi-tenant SaaS (AWS), Single-tenant Private Cloud, or Docker-based On-Premise for air-gapped security.',
    integrationChallenges: 'Legacy REST API rate limiting (60 req/min), complex OAuth2 handshake requirements, and SOAP-to-JSON mapping for older ERPs.'
  });

  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const currentTranscriptionRef = useRef<string>('');
  
  // Audio Playback references
  const nextStartTimeRef = useRef<number>(0);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const outputNodeRef = useRef<GainNode | null>(null);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [transcript]);

  const startSession = async () => {
    try {
      setStatus(SessionStatus.CONNECTING);
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      const inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      audioContextRef.current = inputAudioContext;
      outputAudioContextRef.current = outputAudioContext;
      outputNodeRef.current = outputAudioContext.createGain();
      outputNodeRef.current.connect(outputAudioContext.destination);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            setStatus(SessionStatus.ACTIVE);
            const source = inputAudioContext.createMediaStreamSource(stream);
            const scriptProcessor = inputAudioContext.createScriptProcessor(2048, 1, 1);
            
            scriptProcessor.onaudioprocess = (event) => {
              const inputData = event.inputBuffer.getChannelData(0);
              const pcmBlob = createBlob(inputData);
              sessionPromise.then((session) => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };
            
            source.connect(scriptProcessor);
            scriptProcessor.connect(inputAudioContext.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            const audioData = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioData) {
              const ctx = outputAudioContextRef.current!;
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
              const buffer = await decodeAudioData(decode(audioData), ctx, 24000, 1);
              const source = ctx.createBufferSource();
              source.buffer = buffer;
              source.connect(outputNodeRef.current!);
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += buffer.duration;
              sourcesRef.current.add(source);
              source.onended = () => sourcesRef.current.delete(source);
            }

            if (message.serverContent?.interrupted) {
              sourcesRef.current.forEach(s => s.stop());
              sourcesRef.current.clear();
              nextStartTimeRef.current = 0;
            }

            if (message.serverContent?.inputTranscription) {
              setIsClientSpeaking(true);
              const text = message.serverContent.inputTranscription.text;
              if (text) {
                setTranscript(prev => {
                   const last = prev[prev.length - 1];
                   if (last && last.sender === 'User') {
                     return [...prev.slice(0, -1), { ...last, text: last.text + text }];
                   }
                   return [...prev, { id: Date.now().toString(), sender: 'User', text, timestamp: Date.now() }];
                });
              }
            }

            if (message.serverContent?.outputTranscription) {
              setIsClientSpeaking(false);
              const text = message.serverContent.outputTranscription.text;
              if (text) {
                currentTranscriptionRef.current += text;
                setCurrentLiveAdvice(prev => prev + text);
                
                setTranscript(prev => {
                  const last = prev[prev.length - 1];
                  if (last && last.sender === 'Coach') {
                    return [...prev.slice(0, -1), { ...last, text: last.text + text }];
                  }
                  return [...prev, { id: Date.now().toString(), sender: 'Coach', text, timestamp: Date.now() }];
                });
              }
            }

            if (message.serverContent?.turnComplete) {
              if (currentTranscriptionRef.current.trim()) {
                const cleanAdvice = currentTranscriptionRef.current.trim();
                const type: CoachAdvice['type'] = 
                  cleanAdvice.toLowerCase().includes('objection') ? 'objection' :
                  cleanAdvice.toLowerCase().includes('close') ? 'closing' :
                  cleanAdvice.toLowerCase().includes('past') || cleanAdvice.toLowerCase().includes('history') ? 'historical_context' :
                  'general';

                setAdviceList(prev => [{
                  id: Date.now().toString(),
                  text: cleanAdvice,
                  timestamp: Date.now(),
                  type
                }, ...prev].slice(0, 10));
              }
              currentTranscriptionRef.current = '';
              setCurrentLiveAdvice('');
            }
          },
          onerror: (err) => {
            console.error('Session error:', err);
            setStatus(SessionStatus.ERROR);
          },
          onclose: () => {
            setStatus(SessionStatus.IDLE);
          }
        },
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: `You are a FAST Sales Coach. 
          CRITICAL: KEEP ADVICE TO 1 SENTENCE MAX. RESPOND INSTANTLY.

          CUSTOMER CONTEXT (CRM):
          - Lead: ${selectedCustomer.name} (${selectedCustomer.company})
          - CRM History: ${selectedCustomer.history.pastInteractions}

          PRODUCT TECHNICAL SPECS:
          - Name: ${product.name}
          - Core USP: ${product.usp}
          - Deployment Options: ${product.deploymentOptions}
          - Integration Obstacles: ${product.integrationChallenges}

          MISSION:
          1. Monitor specifically for objections regarding SECURITY, SETUP, or DATA SYNC.
          2. When technical friction arises, reference ${product.deploymentOptions} or ${product.integrationChallenges} to provide a rebuttal.
          3. PUSH the salesperson to handle deployment concerns by mentioning we support On-Prem and Hybrid models.
          4. Keep tips ultra-punchy (1 short sentence).`,
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } }
          }
        }
      });

      sessionRef.current = await sessionPromise;
    } catch (err) {
      console.error('Failed to start session:', err);
      setStatus(SessionStatus.ERROR);
    }
  };

  const stopSession = () => {
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    setStatus(SessionStatus.IDLE);
    setCurrentLiveAdvice('');
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row p-4 lg:p-6 gap-6 max-w-[1800px] mx-auto bg-[#0b0f1a]">
      {/* Left Column: CRM & Control */}
      <div className="w-full lg:w-80 flex flex-col gap-4">
        <div className="bg-slate-800/40 p-5 rounded-2xl border border-slate-700/50 backdrop-blur-md">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <Zap size={20} className="text-yellow-400 fill-yellow-400/20" />
              <h1 className="text-lg font-black tracking-tight text-white uppercase italic text-shadow-glow">UltraCoach</h1>
            </div>
            <div className={`w-2.5 h-2.5 rounded-full ${status === SessionStatus.ACTIVE ? 'bg-green-500 shadow-[0_0_12px_#22c55e]' : status === SessionStatus.CONNECTING ? 'bg-yellow-500 animate-pulse' : 'bg-slate-600'}`} />
          </div>

          <div className="space-y-4">
             <div className="relative">
              <label className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-1 block">Lead Context</label>
              <select 
                disabled={status === SessionStatus.ACTIVE}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm appearance-none cursor-pointer focus:ring-2 focus:ring-blue-500/50 transition-all text-white disabled:opacity-50"
                value={selectedCustomer.id}
                onChange={e => setSelectedCustomer(MOCK_CUSTOMERS.find(c => c.id === e.target.value)!)}
              >
                {MOCK_CUSTOMERS.map(c => (
                  <option key={c.id} value={c.id}>{c.name} ({c.company})</option>
                ))}
              </select>
              <div className="absolute right-3 top-9 pointer-events-none text-slate-500"><ChevronDown size={16} /></div>
            </div>
            
            <button 
              onClick={status === SessionStatus.ACTIVE ? stopSession : startSession}
              disabled={status === SessionStatus.CONNECTING}
              className={`w-full py-4 rounded-xl font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg ${
                status === SessionStatus.ACTIVE 
                ? 'bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20' 
                : 'bg-blue-600 text-white hover:bg-blue-500 shadow-blue-600/20'
              }`}
            >
              {status === SessionStatus.CONNECTING ? 'Booting AI...' : status === SessionStatus.ACTIVE ? 'Kill Session' : 'Enter Call Lobby'}
            </button>
          </div>
        </div>

        {/* Product Config Section */}
        <div className="bg-slate-800/20 rounded-2xl border border-slate-700/30 p-5 overflow-y-auto no-scrollbar">
          <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
            <Settings2 size={14} className="text-purple-400" /> Technical Context
          </h2>
          
          <div className="space-y-4">
            <div>
              <label className="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Deployment Options (Live Injection)</label>
              <textarea 
                className="w-full bg-slate-900/50 border border-slate-700/50 rounded-lg p-2 text-[11px] text-slate-300 resize-none focus:ring-1 focus:ring-blue-500 transition-all"
                rows={3}
                value={product.deploymentOptions}
                onChange={e => setProduct({...product, deploymentOptions: e.target.value})}
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Integration Hurdles & Specs</label>
              <textarea 
                className="w-full bg-slate-900/50 border border-slate-700/50 rounded-lg p-2 text-[11px] text-slate-300 resize-none focus:ring-1 focus:ring-blue-500 transition-all"
                rows={3}
                value={product.integrationChallenges}
                onChange={e => setProduct({...product, integrationChallenges: e.target.value})}
              />
            </div>
            
            <div className="p-3 bg-slate-900/50 rounded-xl border border-slate-700/30">
               <p className="text-[10px] text-slate-500 uppercase font-bold mb-2 flex items-center gap-1"><History size={10}/> Prospect Sentiment</p>
               <p className="text-[11px] text-slate-400 leading-tight italic">
                 {selectedCustomer.history.pastInteractions}
               </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Stream Area */}
      <div className="flex-1 flex flex-col gap-6">
        {/* Dynamic Coach Widget */}
        <div className="bg-slate-800/20 border border-slate-700/50 rounded-3xl p-6 relative overflow-hidden flex flex-col min-h-[400px]">
          <div className="flex items-center justify-between mb-6 z-10">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-full ${isClientSpeaking ? 'bg-blue-500/20 animate-pulse' : 'bg-slate-700/50'}`}>
                <Mic size={20} className={isClientSpeaking ? 'text-blue-400' : 'text-slate-500'} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white leading-none">AI Wingman</h2>
                <p className="text-[10px] text-slate-500 font-mono mt-1 uppercase">
                  {isClientSpeaking ? 'Listening to conversation...' : status === SessionStatus.ACTIVE ? 'Ready to whisper...' : 'Standby'}
                </p>
              </div>
            </div>
            {currentLiveAdvice && (
              <div className="flex items-center gap-2 bg-green-500/10 px-3 py-1 rounded-full border border-green-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-ping" />
                <span className="text-[10px] text-green-400 font-black uppercase tracking-tighter">Instant Feedback</span>
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col justify-center items-center z-10">
            {currentLiveAdvice ? (
              <div className="w-full animate-in fade-in zoom-in duration-300">
                <div className="bg-blue-600/10 border border-blue-500/30 p-8 rounded-3xl backdrop-blur-md shadow-2xl shadow-blue-500/10">
                  <p className="text-3xl font-bold text-white leading-tight tracking-tight text-center">
                    "{currentLiveAdvice}"
                  </p>
                </div>
              </div>
            ) : adviceList.length > 0 ? (
              <div className="w-full opacity-50 grayscale hover:opacity-100 hover:grayscale-0 transition-all duration-500">
                 <AdviceCard advice={adviceList[0]} />
                 <p className="text-center text-[10px] text-slate-500 mt-4 uppercase font-bold tracking-widest">Active Call Highlight</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 text-slate-600">
                <div className="flex gap-1">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className={`w-1 h-8 bg-slate-700 rounded-full ${status === SessionStatus.ACTIVE ? 'animate-bounce' : ''}`} style={{ animationDelay: `${i * 0.1}s` }} />
                  ))}
                </div>
                <p className="text-xs font-mono uppercase">Neural Link Established</p>
              </div>
            )}
          </div>

          <div className={`absolute inset-0 transition-all duration-1000 pointer-events-none ${
            currentLiveAdvice ? 'bg-blue-600/5 opacity-100' : 
            isClientSpeaking ? 'bg-green-600/5 opacity-100' : 'opacity-0'
          }`} />
        </div>

        {/* Real-time Logs */}
        <div className="flex-1 bg-slate-900/50 rounded-2xl border border-slate-800 flex flex-col overflow-hidden">
          <div className="px-6 py-3 border-b border-slate-800 bg-slate-800/20 flex justify-between items-center">
            <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Live Call Stream</h3>
            <div className="text-[10px] font-mono text-slate-600 flex items-center gap-1">
               <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_5px_#3b82f6]" /> REALTIME
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-6 space-y-3 font-mono text-[12px] scrollbar-thin scrollbar-thumb-slate-800">
            {transcript.map((msg) => (
              <div key={msg.id} className="flex gap-3 items-start group">
                <span className={`font-black shrink-0 w-12 text-right text-[10px] mt-1 ${msg.sender === 'User' ? 'text-blue-500/80' : 'text-green-500/80'}`}>
                  {msg.sender === 'User' ? 'RESC' : 'COACH'}
                </span>
                <span className="text-slate-400 group-hover:text-slate-200 transition-colors">{msg.text}</span>
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
