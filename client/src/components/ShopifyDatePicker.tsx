import { useState, useEffect } from "react";
import { format, subDays, subMonths, startOfWeek, startOfMonth, startOfQuarter, startOfYear, endOfDay, endOfWeek, endOfMonth, endOfQuarter, subWeeks, subYears, addDays } from "date-fns";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronRight, Check, Lock, Clock, ArrowRight } from "lucide-react";
import { toast } from "sonner";

export type DatePreset = 
  | 'today' | 'yesterday' | 'last30mins' | 'last12hours'
  | 'last7days' | 'last30days' | 'last90days' | 'last365days' | 'last12months'
  | 'lastWeek' | 'lastMonth' | 'lastYear'
  | 'weekToDate' | 'monthToDate' | 'quarterToDate' | 'yearToDate'
  | 'bfcm2025'
  | 'q1_2025' | 'q2_2025' | 'q3_2025' | 'q4_2024' | 'q4_2025'
  | 'custom' | 'rolling' | 'all';

type RollingUnit = 'days' | 'weeks' | 'months';

interface ShopifyDatePickerProps {
  value: DatePreset;
  onChange: (preset: DatePreset, customRange?: { from: Date; to: Date }) => void;
  customRange?: { from: Date; to: Date };
  maxDataDays?: number;
  userPlan?: string;
}

interface PresetGroup {
  label?: string;
  collapsible?: boolean;
  items: { value: DatePreset; label: string }[];
}

const presetGroups: PresetGroup[] = [
  {
    items: [
      { value: 'today', label: 'Today' },
      { value: 'yesterday', label: 'Yesterday' },
      { value: 'last30mins', label: 'Last 30 minutes' },
      { value: 'last12hours', label: 'Last 12 hours' },
    ]
  },
  {
    items: [
      { value: 'last7days', label: 'Last 7 days' },
      { value: 'last30days', label: 'Last 30 days' },
      { value: 'last90days', label: 'Last 90 days' },
      { value: 'last365days', label: 'Last 365 days' },
      { value: 'last12months', label: 'Last 12 months' },
    ]
  },
  {
    items: [
      { value: 'lastWeek', label: 'Last week' },
      { value: 'lastMonth', label: 'Last month' },
      { value: 'lastYear', label: 'Last year' },
    ]
  },
  {
    items: [
      { value: 'weekToDate', label: 'Week to date' },
      { value: 'monthToDate', label: 'Month to date' },
      { value: 'quarterToDate', label: 'Quarter to date' },
      { value: 'yearToDate', label: 'Year to date' },
    ]
  },
  {
    label: 'Black Friday Cyber Monday',
    collapsible: true,
    items: [
      { value: 'bfcm2025', label: 'BFCM 2025' },
    ]
  },
  {
    label: 'Quarters',
    collapsible: true,
    items: [
      { value: 'q4_2025', label: 'Q4 2025' },
      { value: 'q3_2025', label: 'Q3 2025' },
      { value: 'q2_2025', label: 'Q2 2025' },
      { value: 'q1_2025', label: 'Q1 2025' },
      { value: 'q4_2024', label: 'Q4 2024' },
    ]
  },
];

function getDateRangeForPreset(preset: DatePreset): { from: Date; to: Date } | null {
  if (preset === 'all' || preset === 'custom' || preset === 'rolling') return null;
  
  const today = new Date();
  const now = new Date();
  
  const getQuarterDates = (year: number, quarter: number) => {
    const startMonth = (quarter - 1) * 3;
    const start = new Date(year, startMonth, 1);
    const end = endOfMonth(new Date(year, startMonth + 2, 1));
    return { from: start, to: end };
  };

  const getWeekStart = (date: Date): Date => {
    return startOfWeek(date, { weekStartsOn: 0 });
  };

  switch (preset) {
    case 'today':
      return { from: today, to: endOfDay(today) };
    case 'yesterday':
      return { from: subDays(today, 1), to: endOfDay(subDays(today, 1)) };
    case 'last30mins':
      return { from: new Date(now.getTime() - 30 * 60 * 1000), to: now };
    case 'last12hours':
      return { from: new Date(now.getTime() - 12 * 60 * 60 * 1000), to: now };
    case 'last7days':
      return { from: subDays(today, 6), to: endOfDay(today) };
    case 'last30days':
      return { from: subDays(today, 29), to: endOfDay(today) };
    case 'last90days':
      return { from: subDays(today, 89), to: endOfDay(today) };
    case 'last365days':
      return { from: subDays(today, 364), to: endOfDay(today) };
    case 'last12months':
      return { from: subMonths(today, 12), to: endOfDay(today) };
    case 'lastWeek':
      const lastWeekEnd = subDays(getWeekStart(today), 1);
      const lastWeekStart = subDays(lastWeekEnd, 6);
      return { from: lastWeekStart, to: endOfDay(lastWeekEnd) };
    case 'lastMonth':
      const lastMonthStart = startOfMonth(subMonths(today, 1));
      const lastMonthEnd = endOfMonth(subMonths(today, 1));
      return { from: lastMonthStart, to: lastMonthEnd };
    case 'lastYear':
      const lastYearStart = startOfYear(subYears(today, 1));
      const lastYearEnd = new Date(today.getFullYear() - 1, 11, 31);
      return { from: lastYearStart, to: endOfDay(lastYearEnd) };
    case 'weekToDate':
      return { from: getWeekStart(today), to: endOfDay(today) };
    case 'monthToDate':
      return { from: startOfMonth(today), to: endOfDay(today) };
    case 'quarterToDate':
      return { from: startOfQuarter(today), to: endOfDay(today) };
    case 'yearToDate':
      return { from: startOfYear(today), to: endOfDay(today) };
    case 'bfcm2025':
      return { from: new Date(2025, 10, 28), to: endOfDay(new Date(2025, 11, 2)) };
    case 'q4_2025':
      return getQuarterDates(2025, 4);
    case 'q3_2025':
      return getQuarterDates(2025, 3);
    case 'q2_2025':
      return getQuarterDates(2025, 2);
    case 'q1_2025':
      return getQuarterDates(2025, 1);
    case 'q4_2024':
      return getQuarterDates(2024, 4);
    default:
      return null;
  }
}

function getRollingDateRange(value: number, unit: RollingUnit, includeCurrent: boolean): { from: Date; to: Date } {
  const today = new Date();
  let from: Date;
  let to: Date = endOfDay(today);

  switch (unit) {
    case 'days':
      from = includeCurrent ? subDays(today, value - 1) : subDays(today, value);
      if (!includeCurrent) to = endOfDay(subDays(today, 1));
      break;
    case 'weeks':
      const weeksBack = includeCurrent ? value - 1 : value;
      from = subWeeks(startOfWeek(today, { weekStartsOn: 0 }), weeksBack);
      if (!includeCurrent) to = endOfDay(subDays(startOfWeek(today, { weekStartsOn: 0 }), 1));
      break;
    case 'months':
      const monthsBack = includeCurrent ? value - 1 : value;
      from = subMonths(startOfMonth(today), monthsBack);
      if (!includeCurrent) to = endOfMonth(subMonths(today, 1));
      break;
    default:
      from = subDays(today, value - 1);
  }
  
  return { from, to };
}

function getPresetLabel(preset: DatePreset): string {
  for (const group of presetGroups) {
    const found = group.items.find(item => item.value === preset);
    if (found) return found.label;
  }
  return 'Custom';
}

function calculateDaysFromToday(date: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const targetDate = new Date(date);
  targetDate.setHours(0, 0, 0, 0);
  return Math.ceil((today.getTime() - targetDate.getTime()) / (1000 * 60 * 60 * 24));
}

export function ShopifyDatePicker({ 
  value, 
  onChange, 
  customRange,
  maxDataDays = 365,
  userPlan = 'free'
}: ShopifyDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'fixed' | 'rolling'>('fixed');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    'Black Friday Cyber Monday': false,
    'Quarters': true, // Quarters expanded by default for discoverability
  });
  
  const [tempStartDate, setTempStartDate] = useState<Date | undefined>(customRange?.from);
  const [tempEndDate, setTempEndDate] = useState<Date | undefined>(customRange?.to);
  const [selectedPreset, setSelectedPreset] = useState<DatePreset>(value);
  
  const [rollingValue, setRollingValue] = useState(30);
  const [rollingUnit, setRollingUnit] = useState<RollingUnit>('days');
  const [includeCurrent, setIncludeCurrent] = useState(true);
  
  const [calendarMonth, setCalendarMonth] = useState<Date>(subMonths(new Date(), 1));

  useEffect(() => {
    if (open) {
      setSelectedPreset(value);
      if (customRange) {
        setTempStartDate(customRange.from);
        setTempEndDate(customRange.to);
      } else {
        const range = getDateRangeForPreset(value);
        if (range) {
          setTempStartDate(range.from);
          setTempEndDate(range.to);
        }
      }
    }
  }, [open, value, customRange]);

  const isPresetLocked = (preset: DatePreset): boolean => {
    const range = getDateRangeForPreset(preset);
    if (!range) return false;
    const daysAgo = calculateDaysFromToday(range.from);
    return daysAgo > maxDataDays;
  };

  const handlePresetClick = (preset: DatePreset) => {
    if (isPresetLocked(preset)) {
      toast.error(`Upgrade to access ${getPresetLabel(preset)}`, {
        description: `Your ${userPlan} plan allows ${maxDataDays} days of data.`
      });
      return;
    }
    
    setSelectedPreset(preset);
    const range = getDateRangeForPreset(preset);
    if (range) {
      setTempStartDate(range.from);
      setTempEndDate(range.to);
      if (range.from) {
        setCalendarMonth(new Date(range.from.getFullYear(), range.from.getMonth(), 1));
      }
    }
  };

  const handleDateClick = (date: Date) => {
    if (!tempStartDate || (tempStartDate && tempEndDate)) {
      setTempStartDate(date);
      setTempEndDate(undefined);
      setSelectedPreset('custom');
    } else {
      if (date < tempStartDate) {
        setTempEndDate(tempStartDate);
        setTempStartDate(date);
      } else {
        setTempEndDate(date);
      }
      setSelectedPreset('custom');
    }
  };

  const handleRollingChange = () => {
    const range = getRollingDateRange(rollingValue, rollingUnit, includeCurrent);
    setTempStartDate(range.from);
    setTempEndDate(range.to);
    setSelectedPreset('rolling');
    if (range.from) {
      setCalendarMonth(new Date(range.from.getFullYear(), range.from.getMonth(), 1));
    }
  };

  useEffect(() => {
    if (activeTab === 'rolling') {
      handleRollingChange();
    }
  }, [rollingValue, rollingUnit, includeCurrent, activeTab]);

  const handleApply = () => {
    if (tempStartDate && tempEndDate) {
      if (selectedPreset === 'custom' || selectedPreset === 'rolling') {
        onChange('custom', { from: tempStartDate, to: tempEndDate });
      } else {
        onChange(selectedPreset, { from: tempStartDate, to: tempEndDate });
      }
      setOpen(false);
    }
  };

  const handleCancel = () => {
    setOpen(false);
  };

  const toggleSection = (label: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [label]: !prev[label]
    }));
  };

  const displayLabel = value === 'custom' && customRange?.from
    ? `${format(customRange.from, 'MMM d')} - ${customRange.to ? format(customRange.to, 'MMM d') : '...'}`
    : getPresetLabel(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button 
          variant="outline" 
          className="gap-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 min-w-[160px] justify-between"
          data-testid="date-picker-trigger"
        >
          <span className="text-sm font-medium">{displayLabel}</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0 shadow-lg" align="end" sideOffset={8}>
        <div className="flex bg-background rounded-lg overflow-hidden">
          <div className="w-[160px] border-r border-border bg-muted/20 max-h-[420px] overflow-y-auto">
            {presetGroups.map((group, groupIndex) => (
              <div key={groupIndex}>
                {group.label && group.collapsible ? (
                  <div>
                    <button
                      onClick={() => toggleSection(group.label!)}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/50 transition-colors"
                    >
                      <span>{group.label}</span>
                      {expandedSections[group.label!] ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                    </button>
                    {expandedSections[group.label!] && (
                      <div className="pl-2">
                        {group.items.map((item) => {
                          const locked = isPresetLocked(item.value);
                          return (
                            <button
                              key={item.value}
                              onClick={() => handlePresetClick(item.value)}
                              className={cn(
                                "w-full text-left px-3 py-1.5 text-xs rounded-sm transition-all flex items-center justify-between",
                                locked && "opacity-50 cursor-not-allowed",
                                selectedPreset === item.value && !locked
                                  ? "bg-primary text-primary-foreground font-medium"
                                  : "hover:bg-muted text-foreground"
                              )}
                            >
                              <span className="flex items-center gap-1.5">
                                {item.label}
                                {locked && <Lock className="h-2.5 w-2.5 text-amber-500" />}
                              </span>
                              {selectedPreset === item.value && !locked && <Check className="h-3 w-3" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-1 px-1.5">
                    {group.items.map((item) => {
                      const locked = isPresetLocked(item.value);
                      return (
                        <button
                          key={item.value}
                          onClick={() => handlePresetClick(item.value)}
                          className={cn(
                            "w-full text-left px-2.5 py-1.5 text-xs rounded-sm transition-all flex items-center justify-between",
                            locked && "opacity-50 cursor-not-allowed",
                            selectedPreset === item.value && !locked
                              ? "bg-primary text-primary-foreground font-medium"
                              : "hover:bg-muted text-foreground"
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            {item.label}
                            {locked && <Lock className="h-2.5 w-2.5 text-amber-500" />}
                          </span>
                          {selectedPreset === item.value && !locked && <Check className="h-3 w-3" />}
                        </button>
                      );
                    })}
                  </div>
                )}
                {groupIndex < presetGroups.length - 1 && !group.collapsible && (
                  <div className="border-b border-border/50 mx-2 my-1" />
                )}
              </div>
            ))}
          </div>
          
          <div className="p-3 min-w-[420px]">
            <div className="flex gap-1 mb-3 bg-muted/30 rounded-md p-0.5">
              <button
                onClick={() => setActiveTab('fixed')}
                className={cn(
                  "flex-1 px-3 py-1.5 text-xs font-medium rounded transition-all",
                  activeTab === 'fixed'
                    ? "bg-background shadow-sm text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Fixed
              </button>
              <button
                onClick={() => setActiveTab('rolling')}
                className={cn(
                  "flex-1 px-3 py-1.5 text-xs font-medium rounded transition-all",
                  activeTab === 'rolling'
                    ? "bg-background shadow-sm text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Rolling
              </button>
            </div>

            {activeTab === 'fixed' ? (
              <div className="flex items-center gap-2 mb-3">
                <div className="flex-1">
                  <Input
                    type="text"
                    value={tempStartDate ? format(tempStartDate, 'MMMM d, yyyy') : ''}
                    readOnly
                    className={cn(
                      "text-xs h-8 transition-all",
                      tempStartDate ? "bg-muted/30 font-medium" : "bg-muted/20"
                    )}
                    placeholder="Select start date"
                  />
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                <div className="flex-1">
                  <Input
                    type="text"
                    value={tempEndDate ? format(tempEndDate, 'MMMM d, yyyy') : ''}
                    readOnly
                    className={cn(
                      "text-xs h-8 transition-all",
                      tempEndDate ? "bg-muted/30 font-medium" : "bg-muted/20"
                    )}
                    placeholder="Select end date"
                  />
                </div>
                <button className="p-1.5 hover:bg-muted rounded transition-colors">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                </button>
              </div>
            ) : (
              <div className="mb-3 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Last</span>
                  <Input
                    type="number"
                    value={rollingValue}
                    onChange={(e) => setRollingValue(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-16 h-8 text-xs text-center"
                    min={1}
                  />
                  <Select value={rollingUnit} onValueChange={(v) => setRollingUnit(v as RollingUnit)}>
                    <SelectTrigger className="w-24 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="days">Days</SelectItem>
                      <SelectItem value="weeks">Weeks</SelectItem>
                      <SelectItem value="months">Months</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="include-current"
                    checked={includeCurrent}
                    onCheckedChange={(checked) => setIncludeCurrent(checked as boolean)}
                  />
                  <label htmlFor="include-current" className="text-xs text-muted-foreground cursor-pointer">
                    Include current period
                  </label>
                </div>
              </div>
            )}

            <Calendar
              mode="range"
              selected={tempStartDate && tempEndDate 
                ? { from: tempStartDate, to: tempEndDate } 
                : tempStartDate 
                  ? { from: tempStartDate, to: tempStartDate } 
                  : undefined
              }
              onSelect={(range) => {
                if (range?.from && !range?.to) {
                  handleDateClick(range.from);
                } else if (range?.from && range?.to && range.from.getTime() === range.to.getTime()) {
                  handleDateClick(range.from);
                } else if (range?.to) {
                  handleDateClick(range.to);
                }
              }}
              numberOfMonths={2}
              month={calendarMonth}
              onMonthChange={setCalendarMonth}
              className="rounded border-0"
              classNames={{
                months: "flex space-x-4",
                month: "space-y-2",
                caption: "flex justify-center pt-0.5 relative items-center",
                caption_label: "text-xs font-medium",
                nav: "space-x-1 flex items-center",
                nav_button: "h-6 w-6 bg-transparent p-0 opacity-50 hover:opacity-100 hover:bg-muted rounded transition-all",
                nav_button_previous: "absolute left-0",
                nav_button_next: "absolute right-0",
                table: "w-full border-collapse",
                head_row: "flex",
                head_cell: "text-muted-foreground rounded w-7 font-normal text-[10px]",
                row: "flex w-full mt-1",
                cell: "h-7 w-7 text-center text-xs p-0 relative",
                day: "h-7 w-7 p-0 font-normal text-xs hover:bg-muted rounded transition-all",
                day_range_end: "day-range-end",
                day_selected: "bg-primary text-primary-foreground hover:bg-primary",
                day_today: "bg-accent text-accent-foreground font-medium ring-1 ring-primary/30",
                day_outside: "text-muted-foreground opacity-50",
                day_disabled: "text-muted-foreground opacity-30 cursor-not-allowed",
                day_range_middle: "aria-selected:bg-primary/20 aria-selected:text-foreground",
                day_hidden: "invisible",
              }}
            />

            <div className="flex items-center justify-end gap-2 mt-3 pt-3 border-t border-border">
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs px-4"
                onClick={handleCancel}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className={cn(
                  "h-8 text-xs px-4",
                  (!tempStartDate || !tempEndDate) && "opacity-50 cursor-not-allowed"
                )}
                disabled={!tempStartDate || !tempEndDate}
                onClick={handleApply}
                data-testid="button-apply-dates"
              >
                Apply
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export { getDateRangeForPreset, getPresetLabel };
