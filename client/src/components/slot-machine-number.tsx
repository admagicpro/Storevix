import { useState, useEffect, useRef } from "react";
import { motion, useAnimation, AnimatePresence } from "framer-motion";

interface SlotMachineNumberProps {
  value: number;
  formatter?: (n: number) => string;
  duration?: number;
  className?: string;
}

export function SlotMachineNumber({ 
  value, 
  formatter = (n) => n.toString(),
  duration = 1500,
  className = ""
}: SlotMachineNumberProps) {
  const [isAnimating, setIsAnimating] = useState(true);
  const [displayChars, setDisplayChars] = useState<string[]>([]);
  const [finalChars, setFinalChars] = useState<string[]>([]);
  const animationRef = useRef<NodeJS.Timeout | null>(null);
  const hasAnimatedRef = useRef(false);
  
  const formattedValue = formatter(value);
  
  useEffect(() => {
    const targetChars = formattedValue.split('');
    setFinalChars(targetChars);
    
    if (hasAnimatedRef.current) {
      setDisplayChars(targetChars);
      setIsAnimating(false);
      return;
    }
    
    hasAnimatedRef.current = true;
    setIsAnimating(true);
    
    const spinDuration = duration * 0.7;
    const slowDownDuration = duration * 0.3;
    const startTime = Date.now();
    
    const digits = '0123456789';
    const symbols = '₹%,.KLCr-+ ';
    
    const getRandomChar = (original: string) => {
      if (digits.includes(original)) {
        return digits[Math.floor(Math.random() * digits.length)];
      }
      return original;
    };
    
    const animate = () => {
      const elapsed = Date.now() - startTime;
      const totalDuration = spinDuration + slowDownDuration;
      
      if (elapsed >= totalDuration) {
        setDisplayChars(targetChars);
        setIsAnimating(false);
        return;
      }
      
      const settledCount = Math.floor(
        (Math.max(0, elapsed - spinDuration) / slowDownDuration) * targetChars.length
      );
      
      const newChars = targetChars.map((char, index) => {
        if (index < settledCount) {
          return char;
        }
        
        if (elapsed < spinDuration) {
          const speed = 30 + (elapsed / spinDuration) * 70;
          if (elapsed % speed < speed / 2) {
            return getRandomChar(char);
          }
        } else {
          const charProgress = (index - settledCount) / (targetChars.length - settledCount);
          const shouldSlow = Math.random() > 0.3 + charProgress * 0.4;
          if (shouldSlow) {
            return char;
          }
          return getRandomChar(char);
        }
        
        return getRandomChar(char);
      });
      
      setDisplayChars(newChars);
      animationRef.current = setTimeout(animate, 40);
    };
    
    const initialChars = targetChars.map(char => getRandomChar(char));
    setDisplayChars(initialChars);
    
    animationRef.current = setTimeout(animate, 40);
    
    return () => {
      if (animationRef.current) {
        clearTimeout(animationRef.current);
      }
    };
  }, [value, formattedValue, duration]);
  
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return <span className={className}>{formattedValue}</span>;
  }
  
  return (
    <span className={className}>
      {displayChars.map((char, index) => (
        <motion.span
          key={index}
          initial={{ opacity: 0.7 }}
          animate={{ 
            opacity: 1,
            scale: isAnimating && char !== finalChars[index] ? [1, 1.02, 1] : 1
          }}
          transition={{ duration: 0.05 }}
          style={{ display: 'inline-block', minWidth: char === ' ' ? '0.25em' : undefined }}
        >
          {char}
        </motion.span>
      ))}
    </span>
  );
}

export function SlotMachineValue({ 
  value, 
  formatter,
  duration = 1500,
  className = ""
}: SlotMachineNumberProps) {
  const [phase, setPhase] = useState<'spin' | 'slow' | 'done'>('spin');
  const [displayValue, setDisplayValue] = useState(0);
  const startTimeRef = useRef(Date.now());
  
  useEffect(() => {
    startTimeRef.current = Date.now();
    setPhase('spin');
    
    const spinDuration = duration * 0.6;
    const slowDuration = duration * 0.4;
    
    let frame: number;
    
    const animate = () => {
      const elapsed = Date.now() - startTimeRef.current;
      
      if (elapsed < spinDuration) {
        const randomMultiplier = 0.5 + Math.random();
        setDisplayValue(Math.floor(value * randomMultiplier));
        frame = requestAnimationFrame(animate);
      } else if (elapsed < spinDuration + slowDuration) {
        setPhase('slow');
        const slowProgress = (elapsed - spinDuration) / slowDuration;
        const eased = 1 - Math.pow(1 - slowProgress, 3);
        const current = Math.floor(value * (0.7 + eased * 0.3));
        setDisplayValue(current);
        frame = requestAnimationFrame(animate);
      } else {
        setPhase('done');
        setDisplayValue(value);
      }
    };
    
    frame = requestAnimationFrame(animate);
    
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  
  const formatted = formatter ? formatter(displayValue) : displayValue.toString();
  
  return (
    <motion.span 
      className={className}
      animate={{
        scale: phase === 'done' ? [1.02, 1] : 1
      }}
      transition={{ duration: 0.2 }}
    >
      {formatted}
    </motion.span>
  );
}
