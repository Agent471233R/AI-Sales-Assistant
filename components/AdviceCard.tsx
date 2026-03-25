
import React from 'react';
import { CoachAdvice } from '../types';
import { Sparkles, ShieldAlert, Target, Info, Database } from 'lucide-react';

interface AdviceCardProps {
  advice: CoachAdvice;
}

const AdviceCard: React.FC<AdviceCardProps> = ({ advice }) => {
  const getIcon = () => {
    switch (advice.type) {
      case 'objection': return <ShieldAlert className="w-5 h-5 text-red-400" />;
      case 'closing': return <Target className="w-5 h-5 text-green-400" />;
      case 'product_info': return <Info className="w-5 h-5 text-blue-400" />;
      case 'historical_context': return <Database className="w-5 h-5 text-amber-400" />;
      default: return <Sparkles className="w-5 h-5 text-purple-400" />;
    }
  };

  const getColor = () => {
    switch (advice.type) {
      case 'objection': return 'border-red-500/30 bg-red-500/10';
      case 'closing': return 'border-green-500/30 bg-green-500/10';
      case 'product_info': return 'border-blue-500/30 bg-blue-500/10';
      case 'historical_context': return 'border-amber-500/30 bg-amber-500/10 shadow-[0_0_15px_rgba(245,158,11,0.1)]';
      default: return 'border-purple-500/30 bg-purple-500/10';
    }
  };

  return (
    <div className={`p-5 rounded-2xl border ${getColor()} transition-all duration-500 animate-in fade-in slide-in-from-bottom-2`}>
      <div className="flex items-center gap-2 mb-3">
        {getIcon()}
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          {advice.type.replace('_', ' ')}
        </span>
        <span className="text-[10px] text-slate-500 ml-auto font-mono">
          {new Date(advice.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>
      </div>
      <p className="text-base font-semibold leading-relaxed text-slate-100">
        {advice.text}
      </p>
    </div>
  );
};

export default AdviceCard;
