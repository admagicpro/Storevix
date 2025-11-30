/**
 * Format number with Indian locale (commas) - shows full numbers
 * Examples: 1234 -> ₹1,234, 123456 -> ₹1,23,456, 12345678 -> ₹1,23,45,678
 */
export function formatIndianNumber(value: number): string {
  if (value === 0) return '₹0';
  
  const sign = value < 0 ? '-' : '';
  const absValue = Math.abs(Math.floor(value));
  
  // Convert to string and add Indian commas
  const str = absValue.toString();
  const len = str.length;
  
  let result = '';
  let count = 0;
  
  // Add commas from right to left: every 2 digits after first 3
  for (let i = len - 1; i >= 0; i--) {
    if (count === 3 || (count > 3 && (count - 3) % 2 === 0)) {
      result = ',' + result;
    }
    result = str[i] + result;
    count++;
  }
  
  return `${sign}₹${result}`;
}

/**
 * Format number with abbreviations for responsive/mobile views
 * Examples: 1234 -> 1.23K, 123456 -> 1.23L, 12345678 -> 1.23Cr
 */
export function formatIndianNumberCompact(value: number, decimals = 2): string {
  if (value === 0) return '₹0';
  
  const absValue = Math.abs(value);
  
  // Crores (1,00,00,000+)
  if (absValue >= 1e7) {
    const crores = value / 1e7;
    return `₹${crores.toFixed(decimals)}Cr`;
  }
  
  // Lakhs (1,00,000+)
  if (absValue >= 1e5) {
    const lakhs = value / 1e5;
    return `₹${lakhs.toFixed(decimals)}L`;
  }
  
  // Thousands (1,000+)
  if (absValue >= 1e3) {
    const thousands = value / 1e3;
    return `₹${thousands.toFixed(decimals)}K`;
  }
  
  // Less than 1000 - show full value
  return `₹${value.toFixed(0)}`;
}

/**
 * Format number with Indian locale but no currency symbol
 * Shows full numbers with commas
 * Examples: 1234 -> 1,234, 123456 -> 1,23,456
 */
export function formatIndianNumberNoSymbol(value: number): string {
  if (value === 0) return '0';
  
  const sign = value < 0 ? '-' : '';
  const absValue = Math.abs(Math.floor(value));
  
  // Convert to string and add Indian commas
  const str = absValue.toString();
  const len = str.length;
  
  let result = '';
  let count = 0;
  
  // Add commas from right to left: every 2 digits after first 3
  for (let i = len - 1; i >= 0; i--) {
    if (count === 3 || (count > 3 && (count - 3) % 2 === 0)) {
      result = ',' + result;
    }
    result = str[i] + result;
    count++;
  }
  
  return `${sign}${result}`;
}

/**
 * Format number with abbreviations and no currency symbol
 * Used for counts and percentages on mobile
 */
export function formatIndianNumberNoSymbolCompact(value: number, decimals = 2): string {
  if (value === 0) return '0';
  
  const absValue = Math.abs(value);
  
  // Crores
  if (absValue >= 1e7) {
    const crores = value / 1e7;
    return `${crores.toFixed(decimals)}Cr`;
  }
  
  // Lakhs
  if (absValue >= 1e5) {
    const lakhs = value / 1e5;
    return `${lakhs.toFixed(decimals)}L`;
  }
  
  // Thousands
  if (absValue >= 1e3) {
    const thousands = value / 1e3;
    return `${thousands.toFixed(decimals)}K`;
  }
  
  return `${value.toFixed(0)}`;
}
