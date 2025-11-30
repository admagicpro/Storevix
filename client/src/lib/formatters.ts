/**
 * Format number in Indian numbering system
 * Examples: 1234 -> 1.23K, 123456 -> 1.23L, 12345678 -> 1.23Cr
 */
export function formatIndianNumber(value: number, decimals = 2): string {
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
 * Used for counts and percentages
 */
export function formatIndianNumberNoSymbol(value: number, decimals = 2): string {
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
