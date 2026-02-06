import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Zap, 
  ClipboardList, 
  TrendingUp, 
  Users, 
  User, 
  Settings, 
  History, 
  LogOut,
  ChevronLeft,
  Loader2,
  WifiOff
} from 'lucide-react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { 
  collection, 
  query, 
  onSnapshot, 
  doc, 
  setDoc, 
  deleteDoc, 
  writeBatch, 
  orderBy 
} from 'firebase/firestore';
import { auth, db } from './firebase.ts';
import { ViewState, Record, DailyReport, ExpenseBreakdown, UnitType, CategorySales } from './types.ts';
import QuickEntry from './components/QuickEntry.tsx';
import ClassicRecording from './components/ClassicRecording.tsx';
import Summary from './components/Summary.tsx';
import Reports from './components/Reports.tsx';
import ManageAgents from './components/ManageAgents.tsx';
import StatsWidget from './components/StatsWidget.tsx';
import Logo from './components/Logo.tsx';
import AuthScreen from './components/AuthScreen.tsx';
import VerificationScreen from './components/VerificationScreen.tsx';

const App: React.FC = () => {
  const [showSplash, setShowSplash] = useState(true);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  const [view, setView] = useState<ViewState>('HOME');
  const [records, setRecords] = useState<Record[]>([]); // Current Day's Records
  const [reports, setReports] = useState<DailyReport[]>([]); // Historical Reports
  const [extraExpenses, setExtraExpenses] = useState<number>(0);
  const [editingRecord, setEditingRecord] = useState<Record | null>(null);
  
  // Live Clock State for Home Screen
  const [currentTime, setCurrentTime] = useState(new Date());

  // Initial Load & Auth Logic
  useEffect(() => {
    // 1. Splash Screen Timer
    const splashTimer = setTimeout(() => {
      setShowSplash(false);
    }, 2500); 

    // 2. Firebase Auth Listener
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });

    // 3. Clock Timer
    const clockTimer = setInterval(() => setCurrentTime(new Date()), 1000);
    
    return () => {
      clearTimeout(splashTimer);
      clearInterval(clockTimer);
      unsubscribeAuth();
    };
  }, []);

  // Firestore Listeners
  useEffect(() => {
    if (!user) {
      setRecords([]);
      setReports([]);
      setDbError(null);
      return;
    }

    // Listen to Current Records
    const recordsQuery = query(
      collection(db, `users/${user.uid}/current_records`),
      orderBy('timestamp', 'desc')
    );
    
    const unsubscribeRecords = onSnapshot(recordsQuery, (snapshot) => {
      const fetchedRecords: Record[] = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Record));
      setRecords(fetchedRecords);
      setDbError(null); // Clear error on success
    }, (error) => {
      console.error("DB Connection Error (Records):", error);
      setDbError(error.message);
    });

    // Listen to Reports
    const reportsQuery = query(
      collection(db, `users/${user.uid}/daily_reports`),
      orderBy('date', 'desc')
    );

    const unsubscribeReports = onSnapshot(reportsQuery, (snapshot) => {
      const fetchedReports: DailyReport[] = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as DailyReport));
      setReports(fetchedReports);
    }, (error) => {
      console.error("DB Connection Error (Reports):", error);
    });

    return () => {
      unsubscribeRecords();
      unsubscribeReports();
    };
  }, [user]);

  // Handle Browser Navigation (Back Button)
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (event.state && event.state.view) {
        setView(event.state.view);
      } else {
        setView('HOME');
      }
    };

    try {
      if (!window.history.state) {
        window.history.replaceState({ view: 'HOME' }, '', '#home');
      }
    } catch (e) {
      console.warn("History API restricted, navigation state might not persist properly:", e);
    }

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setView('HOME');
    } catch (error) {
      console.error("Error signing out: ", error);
    }
  };

  const navigateTo = (newView: ViewState) => {
    try {
      window.history.pushState({ view: newView }, '', `#${newView.toLowerCase()}`);
    } catch (e) {
      console.warn("History API restricted:", e);
    }
    setView(newView);
    window.scrollTo(0, 0);
  };

  const goBack = () => {
    if (view === 'HOME') return;

    if (view === 'CLASSIC_RECORDING' && editingRecord) {
      setEditingRecord(null);
      navigateTo('TODAY_SUMMARY');
      return;
    }
    navigateTo('HOME');
  };

  const addRecord = async (newEntry: Record | Record[]) => {
    if (!user) return;

    try {
      if (Array.isArray(newEntry)) {
        const batch = writeBatch(db);
        newEntry.forEach(record => {
          const docRef = doc(db, `users/${user.uid}/current_records`, record.id);
          batch.set(docRef, record);
        });
        await batch.commit();
      } else {
        await setDoc(doc(db, `users/${user.uid}/current_records`, newEntry.id), newEntry);
      }
      setEditingRecord(null);
      navigateTo('TODAY_SUMMARY');
    } catch (e) {
      console.error("Error saving record:", e);
      alert("Failed to save record. Please check your connection.");
    }
  };

  const handleEdit = (record: Record) => {
    setEditingRecord(record);
    navigateTo('CLASSIC_RECORDING');
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, `users/${user.uid}/current_records`, id));
    } catch (e) {
      console.error("Error deleting record:", e);
    }
  };

  const handleSaveDay = async (expenses: ExpenseBreakdown, salesData: CategorySales[]) => {
    if (!user) return;

    const totalFarmerPayment = records.reduce((sum, r) => sum + r.totalFarmerPayment, 0);
    const totalAgentCommission = records.reduce((sum, r) => sum + r.totalAgentCommission, 0);
    
    const customExpensesTotal = expenses.customExpenses 
      ? expenses.customExpenses.reduce((acc, curr) => acc + curr.amount, 0) 
      : 0;

    const totalExpenseCost = expenses.transport + expenses.lunch + expenses.fuel + expenses.other + customExpensesTotal;
    
    const totalKgs = records.filter(r => r.unit === UnitType.KG).reduce((sum, r) => sum + r.totalQuantity, 0);
    const totalPieces = records.filter(r => r.unit === UnitType.PCS).reduce((sum, r) => sum + r.totalQuantity, 0);

    const reportId = Date.now().toString();
    const newReport: DailyReport = {
      id: reportId,
      date: Date.now(),
      records: [...records],
      expenses,
      salesData,
      summary: {
        totalKgs,
        totalPieces,
        totalFarmerPay: totalFarmerPayment,
        totalAgentComm: totalAgentCommission,
        totalExpenseCost,
        grandTotal: totalFarmerPayment + totalAgentCommission + totalExpenseCost
      }
    };

    try {
      const batch = writeBatch(db);
      
      // 1. Save Report
      const reportRef = doc(db, `users/${user.uid}/daily_reports`, reportId);
      batch.set(reportRef, newReport);

      // 2. Clear Current Records
      records.forEach(r => {
        const recordRef = doc(db, `users/${user.uid}/current_records`, r.id);
        batch.delete(recordRef);
      });

      // 3. Clear Agent Payments (Local Storage only in previous version, now we handle via Firestore if needed, 
      // but 'avocado_agent_payments_v1' was localStorage. 
      // If we want to clear agent payments on day end, we should batch delete them too.
      // However, usually payments persist until settled. Let's assume we don't clear payments automatically in Firestore version
      // or we clear the localStorage legacy if it exists.)
      localStorage.removeItem('avocado_agent_payments_v1');

      await batch.commit();
      
      navigateTo('VIEW_REPORTS');
    } catch (e) {
      console.error("Error saving day:", e);
      alert("Failed to save report. Please check your connection.");
    }
  };

  const handleClearDay = async () => {
    if (!user) return;
    if (confirm("Are you sure you want to start a new day? This will delete all unsaved records from Today's Summary.")) {
      try {
        const batch = writeBatch(db);
        records.forEach(r => {
          const recordRef = doc(db, `users/${user.uid}/current_records`, r.id);
          batch.delete(recordRef);
        });
        await batch.commit();
        localStorage.removeItem('avocado_agent_payments_v1');
        navigateTo('HOME');
      } catch (e) {
        console.error("Error clearing day:", e);
      }
    }
  };

  const totalSpent = records.reduce((acc, curr) => acc + curr.rowTotal, 0);

  // Splash Screen Render
  if (showSplash) {
    return (
      <div className="fixed inset-0 bg-gradient-to-br from-emerald-600 to-green-800 z-[100] flex flex-col items-center justify-center text-white p-4">
        <div className="animate-float mb-6">
          <div className="w-40 h-40 bg-white rounded-[2.5rem] shadow-2xl flex items-center justify-center transform rotate-3">
             <Logo size={100} />
          </div>
        </div>
        <h1 className="text-5xl font-black tracking-tight mb-2 animate-in fade-in slide-in-from-bottom-4 duration-700">AvoFlow</h1>
        <p className="text-emerald-100 font-bold tracking-widest uppercase text-xs mb-8 animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-100">
          Smart Business Manager
        </p>
        <Loader2 className="animate-spin text-emerald-200" size={32} />
        <div className="absolute bottom-10 text-emerald-200/50 text-[10px] uppercase font-bold tracking-[0.2em]">
          Powered by Intelligence
        </div>
      </div>
    );
  }

  // Auth Loading State (after splash, before auth confirmed)
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center">
        <Loader2 className="animate-spin text-emerald-500" size={32} />
      </div>
    );
  }

  // Not Logged In
  if (!user) {
    return <AuthScreen />;
  }

  // Email Not Verified Gatekeeper
  if (!user.emailVerified) {
    return <VerificationScreen email={user.email} />;
  }

  const renderView = () => {
    switch (view) {
      case 'HOME':
        return (
          <div className="flex flex-col gap-6 p-4 max-w-6xl mx-auto animate-in fade-in duration-500 w-full">
            {dbError && (
               <div className="bg-rose-50 border border-rose-100 text-rose-600 p-4 rounded-xl flex items-center gap-3 animate-in slide-in-from-top-2">
                  <WifiOff size={20} />
                  <div>
                    <div className="font-bold text-sm">Connection Issue</div>
                    <div className="text-xs opacity-80">Unable to load data. Check your internet or permissions.</div>
                  </div>
               </div>
            )}

            <div className="bg-gradient-to-br from-emerald-500 via-emerald-600 to-green-600 rounded-3xl p-8 shadow-2xl relative overflow-hidden group">
              {/* Desktop Clock */}
              <div className="absolute top-8 right-8 text-right z-20 hidden sm:block">
                  <div className="text-3xl font-mono font-black text-white/90 tracking-widest leading-none mb-1">
                    {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div className="text-emerald-100 font-bold text-xs uppercase tracking-wider">
                    {currentTime.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
                  </div>
              </div>

              <div className="relative z-10">
                 {/* Mobile Clock */}
                 <div className="sm:hidden mb-4 border-b border-emerald-400/30 pb-4">
                     <div className="font-mono font-black text-white/90 text-2xl tracking-widest leading-none mb-1">
                        {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                     </div>
                     <div className="text-emerald-100/80 text-xs font-bold uppercase tracking-wider">
                        {currentTime.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
                     </div>
                 </div>

                <h1 className="text-white text-2xl md:text-4xl font-black mb-1 leading-tight capitalize">
                  Welcome,<br/>
                  {user.displayName ? user.displayName.split(' ')[0] : user.email?.split('@')[0]}
                </h1>
                <p className="text-emerald-50 text-xs md:text-sm font-bold uppercase tracking-wider opacity-80">Avocado Business Intelligence</p>
              </div>
              <div className="absolute top-4 right-4 transition-transform group-hover:scale-110 duration-700 opacity-20 sm:opacity-90">
                <div className="bg-white/10 p-4 rounded-3xl backdrop-blur-sm border border-white/10">
                  <Logo size={120} />
                </div>
              </div>
              <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-white/10 rounded-full blur-2xl"></div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <MenuButton 
                onClick={() => { setEditingRecord(null); navigateTo('QUICK_ENTRY'); }}
                icon={<Zap size={24} />} 
                title="Quick Entry Wizard" 
                subtitle="Fast auto-advance entry" 
                color="bg-emerald-500" 
              />
              <MenuButton 
                onClick={() => { setEditingRecord(null); navigateTo('CLASSIC_RECORDING'); }}
                icon={<Plus size={24} />} 
                title="Classic Recording" 
                subtitle="Traditional shamba entry" 
                color="bg-sky-500" 
              />
              <MenuButton 
                onClick={() => navigateTo('TODAY_SUMMARY')}
                icon={<ClipboardList size={24} />} 
                title="Today's Summary" 
                subtitle="View, edit & finalize today" 
                color="bg-indigo-500" 
              />
              <MenuButton 
                onClick={() => navigateTo('VIEW_REPORTS')}
                icon={<TrendingUp size={24} />} 
                title="View Reports" 
                subtitle="Profit, History & Export" 
                color="bg-violet-600" 
              />
              <MenuButton 
                onClick={() => navigateTo('MANAGE_AGENTS')}
                icon={<Users size={24} />} 
                title="Manage Agents" 
                subtitle="Add or view agents & shambas" 
                color="bg-purple-600" 
              />
            </div>

            <div className="grid grid-cols-3 gap-3 mt-2 max-w-lg mx-auto w-full md:mx-0">
              <IconButton icon={<User size={20} />} label="Profile" />
              <IconButton icon={<Settings size={20} />} label="Settings" />
              <IconButton icon={<History size={20} />} label="History" />
            </div>

            <StatsWidget visited={records.length} spent={totalSpent} />
          </div>
        );
      case 'QUICK_ENTRY':
        return <QuickEntry onSave={addRecord} onBack={goBack} />;
      case 'CLASSIC_RECORDING':
        return <ClassicRecording editRecord={editingRecord} onSave={addRecord} onBack={goBack} />;
      case 'TODAY_SUMMARY':
        return (
          <Summary 
            records={records} 
            extraExpenses={extraExpenses} 
            setExtraExpenses={setExtraExpenses} 
            onEdit={handleEdit} 
            onDelete={handleDelete} 
            onBack={goBack}
            onSaveDay={handleSaveDay}
            onClearDay={handleClearDay}
            onQuickEntry={() => { setEditingRecord(null); navigateTo('QUICK_ENTRY'); }}
          />
        );
      case 'VIEW_REPORTS':
        return <Reports reports={reports} onBack={goBack} />;
      case 'MANAGE_AGENTS':
        return <ManageAgents onBack={goBack} reports={reports} />;
      default:
        return <div>View not found</div>;
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] pb-10 antialiased">
      <nav className="flex justify-between items-center px-6 py-4 bg-white/80 backdrop-blur-md sticky top-0 z-50 border-b border-slate-100">
        <div className="flex items-center gap-3">
          {view !== 'HOME' && (
            <button onClick={goBack} className="p-2 hover:bg-slate-100 rounded-full transition-all active:scale-90">
              <ChevronLeft size={20} className="text-slate-600" />
            </button>
          )}
          <div className="flex-center gap-2 flex">
            <div className="bg-emerald-100 p-1 rounded-lg">
              <Logo size={24} />
            </div>
            <span className="font-black text-emerald-600 text-xl tracking-tight">AvoFlow</span>
          </div>
        </div>
        <button 
          onClick={handleLogout}
          className="p-2 hover:bg-rose-50 rounded-full text-slate-300 hover:text-rose-500 transition-colors"
          title="Sign Out"
        >
          <LogOut size={20} />
        </button>
      </nav>
      {renderView()}
    </div>
  );
};

interface MenuButtonProps {
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  color: string;
}

const MenuButton: React.FC<MenuButtonProps> = ({ onClick, icon, title, subtitle, color }) => (
  <button 
    onClick={onClick}
    className={`${color} w-full text-left p-6 rounded-3xl shadow-xl shadow-slate-200/50 transition-all active:scale-[0.99] hover:brightness-110 text-white flex items-center gap-5 group relative overflow-hidden h-32`}
  >
    <div className="bg-white/20 p-3 rounded-2xl group-hover:scale-110 transition-transform duration-500">{icon}</div>
    <div className="relative z-10">
      <div className="font-black text-xl leading-tight tracking-tight">{title}</div>
      <div className="text-white/70 text-xs font-bold uppercase tracking-wider mt-1">{subtitle}</div>
    </div>
    <div className="absolute -right-4 top-1/2 -translate-y-1/2 opacity-10 group-hover:opacity-20 transition-opacity">
      {icon}
    </div>
  </button>
);

const IconButton: React.FC<{ icon: React.ReactNode; label: string }> = ({ icon, label }) => (
  <button className="flex flex-col items-center justify-center gap-2 p-4 bg-white rounded-3xl shadow-lg shadow-slate-100 border border-slate-50 text-slate-500 hover:text-emerald-600 transition-all active:scale-95">
    {icon}
    <span className="text-[10px] font-black uppercase tracking-widest">{label}</span>
  </button>
);

export default App;