import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Check, Pencil, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { isValidJabatan, ManPowerRecord, normalizeValidRole, OUTLETS, OutletName, STAFF_ROLES, StaffRole } from '../types';

export const MANPOWER_LOCAL_KEY = 'justus_manpower_local';

interface ManPowerPanelProps {
  userUid: string | null;
  isAdmin: boolean;
  defaultOutlet?: OutletName;
  onSignIn?: () => void;
}

export const ManPowerPanel: React.FC<ManPowerPanelProps> = ({
  userUid,
  isAdmin,
  defaultOutlet,
  onSignIn,
}) => {
  const [records, setRecords] = useState<ManPowerRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Input form state: Nama, Jabatan, Outlet
  const [fullName, setFullName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('Server');
  const [outlet, setOutlet] = useState<OutletName>(defaultOutlet || 'SH Kemang');
  const [formError, setFormError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<StaffRole>('Server');
  const [editOutlet, setEditOutlet] = useState<OutletName>('SH Kemang');

  // List filters
  const [outletFilter, setOutletFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (defaultOutlet) {
      setOutlet(defaultOutlet);
    }
  }, [defaultOutlet]);

  useEffect(() => {
    if (!userUid) {
      try {
        const raw = localStorage.getItem(MANPOWER_LOCAL_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          let changed = false;
          const cleaned: ManPowerRecord[] = parsed.map((item) => {
            const norm = normalizeValidRole(item?.staffRole);
            if (item?.staffRole !== norm) changed = true;
            return { ...item, staffRole: norm };
          });
          if (changed) {
            localStorage.setItem(MANPOWER_LOCAL_KEY, JSON.stringify(cleaned));
          }
          setRecords(cleaned);
        } else {
          setRecords([]);
        }
      } catch {
        setRecords([]);
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = query(
      collection(db, 'manpower'),
      where('isActive', '==', true),
      limit(150)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ManPowerRecord[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              fullName: data.fullName || '',
              staffRole: normalizeValidRole(data.staffRole),
              outlet: (data.outlet || 'SH Kemang') as OutletName,
              isActive: Boolean(data.isActive),
              createdBy: data.createdBy || '',
            };
          })
          .sort((a, b) => a.fullName.localeCompare(b.fullName));
        setRecords(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'manpower');
      }
    );

    return unsub;
  }, [userUid]);

  const filteredRecords = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return records.filter((r) => {
      if (outletFilter !== 'All' && r.outlet !== outletFilter) return false;
      if (
        term &&
        !r.fullName.toLowerCase().includes(term) &&
        !r.staffRole.toLowerCase().includes(term) &&
        !r.outlet.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [records, outletFilter, searchTerm]);

  const handleAddManPower = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaveMessage('');
    if (!isValidJabatan(staffRole)) {
      setFormError(`Jabatan tidak valid! Hanya boleh: ${STAFF_ROLES.join(', ')}`);
      return;
    }
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setFormError('Nama staff minimal 2 karakter.');
      return;
    }

    const exists = records.some(
      (r) => r.outlet === outlet && r.fullName.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (exists) {
      setFormError(`${cleanName} sudah terdaftar di ${outlet}.`);
      return;
    }

    if (!userUid) {
      const nextItem: ManPowerRecord = {
        id: `local_${Date.now()}`,
        fullName: cleanName.slice(0, 100),
        staffRole,
        outlet,
        isActive: true,
        createdBy: 'local',
      };
      const updated = [...records, nextItem].sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      );
      setRecords(updated);
      try {
        localStorage.setItem(MANPOWER_LOCAL_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage quota errors
      }
      setFullName('');
      setSaveMessage(`${cleanName} (${staffRole} · ${outlet}) berhasil ditambahkan.`);
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'manpower'), {
        fullName: cleanName.slice(0, 100),
        staffRole,
        outlet,
        isActive: true,
        createdBy: userUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFullName('');
      setSaveMessage(`${cleanName} (${staffRole} · ${outlet}) berhasil disimpan ke cloud.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'manpower');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: ManPowerRecord) => {
    setEditingId(item.id);
    setEditName(item.fullName);
    setEditRole(item.staffRole);
    setEditOutlet(item.outlet);
    setFormError('');
    setSaveMessage('');
  };

  const handleSaveEdit = async (item: ManPowerRecord) => {
    if (!isValidJabatan(editRole)) {
      setFormError(`Jabatan tidak valid! Hanya boleh: ${STAFF_ROLES.join(', ')}`);
      return;
    }
    const cleanName = editName.trim();
    if (cleanName.length < 2) {
      setFormError('Nama staff minimal 2 karakter.');
      return;
    }

    if (!userUid) {
      const updated = records
        .map((r) =>
          r.id === item.id
            ? { ...r, fullName: cleanName.slice(0, 100), staffRole: editRole, outlet: editOutlet }
            : r
        )
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
      setRecords(updated);
      try {
        localStorage.setItem(MANPOWER_LOCAL_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage quota errors
      }
      setEditingId(null);
      setSaveMessage(`Data ${cleanName} berhasil diperbarui.`);
      return;
    }

    try {
      await updateDoc(doc(db, 'manpower', item.id), {
        fullName: cleanName.slice(0, 100),
        staffRole: editRole,
        outlet: editOutlet,
        isActive: true,
        updatedAt: serverTimestamp(),
      });
      setEditingId(null);
      setSaveMessage(`Data ${cleanName} berhasil diperbarui.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `manpower/${item.id}`);
    }
  };

  const handleDeleteManPower = async (item: ManPowerRecord) => {
    setSaveMessage('');
    if (!userUid) {
      const updated = records.filter((r) => r.id !== item.id);
      setRecords(updated);
      try {
        localStorage.setItem(MANPOWER_LOCAL_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage quota errors
      }
      return;
    }

    try {
      await deleteDoc(doc(db, 'manpower', item.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `manpower/${item.id}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Form Input Man Power */}
      <div
        id="manpowerForm"
        className="bg-[#181614] border border-stone-800 rounded-xl p-5 md:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-800 pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-500">
              <Users className="w-4 h-4" />
              <span>Database Staff Outlet · Input Man Power</span>
            </div>
            <h3 className="font-display text-xl font-bold text-stone-100">
              INPUT MAN POWER
            </h3>
            <p className="text-xs text-stone-400">
              Tambahkan Nama, Jabatan, dan Outlet staff. Data otomatis tersedia di Calibrasi SOS, Monitoring SOS, dan Regional Manager.
            </p>
          </div>

          {!userUid && onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Masuk Google untuk Sinkron Cloud
            </button>
          )}
        </div>

        <form onSubmit={handleAddManPower} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label htmlFor="mp-nama" className="block text-xs font-medium text-stone-300 mb-1.5">
                Nama Staff
              </label>
              <input
                id="mp-nama"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (formError) setFormError('');
                  if (saveMessage) setSaveMessage('');
                }}
                placeholder="Contoh: Budi Santoso"
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="mp-jabatan" className="block text-xs font-medium text-stone-300 mb-1.5">
                Jabatan
              </label>
              <select
                id="mp-jabatan"
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2.5 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="mp-outlet" className="block text-xs font-medium text-stone-300 mb-1.5">
                Outlet
              </label>
              <select
                id="mp-outlet"
                value={outlet}
                onChange={(e) => setOutlet(e.target.value as OutletName)}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2.5 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                {OUTLETS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{saving ? 'Menyimpan...' : 'Tambah'}</span>
              </button>
            </div>
          </div>

          {formError && <p className="text-xs text-red-400">{formError}</p>}
          {saveMessage && <p className="text-xs text-emerald-400">{saveMessage}</p>}
        </form>
      </div>

      {/* Filter & Roster List */}
      <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama atau jabatan..."
              className="bg-[#12100e] border border-stone-700 rounded-lg pl-9 pr-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500 w-56"
            />
          </div>

          <select
            value={outletFilter}
            onChange={(e) => setOutletFilter(e.target.value)}
            className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
          >
            <option value="All">Semua Outlet</option>
            {OUTLETS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>

        <span className="text-xs text-stone-400 font-mono tabular-nums">
          Total Man Power: {filteredRecords.length}
        </span>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-[#181614] border border-stone-800 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="bg-[#181614] border border-stone-800 rounded-xl p-10 text-center text-xs text-stone-400">
          Belum ada data Man Power pada filter ini. Gunakan form di atas untuk menambahkan Nama, Jabatan, dan Outlet staff.
        </div>
      ) : (
        <div className="bg-[#181614] border border-stone-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-800 text-xs text-stone-400">
                <th className="py-3 px-4 font-medium w-14">No</th>
                <th className="py-3 px-4 font-medium">Nama Staff</th>
                <th className="py-3 px-4 font-medium">Jabatan</th>
                <th className="py-3 px-4 font-medium">Outlet</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-xs">
              {filteredRecords.map((item, idx) => {
                const canModify = !userUid || isAdmin || item.createdBy === userUid;
                const isEditing = editingId === item.id;
                return (
                  <tr key={item.id} className="hover:bg-stone-900/50 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-stone-400">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-medium text-stone-100">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          maxLength={100}
                          className="w-full bg-[#12100e] border border-amber-600 rounded px-2.5 py-1 text-xs text-stone-100"
                        />
                      ) : (
                        item.fullName
                      )}
                    </td>
                    <td className="py-3 px-4 text-amber-400">
                      {isEditing ? (
                        <select
                          value={editRole}
                          onChange={(e) => setEditRole(e.target.value as StaffRole)}
                          className="bg-[#12100e] border border-amber-600 rounded px-2 py-1 text-xs text-stone-100"
                        >
                          {STAFF_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        item.staffRole
                      )}
                    </td>
                    <td className="py-3 px-4 text-stone-300 whitespace-nowrap">
                      {isEditing ? (
                        <select
                          value={editOutlet}
                          onChange={(e) => setEditOutlet(e.target.value as OutletName)}
                          className="bg-[#12100e] border border-amber-600 rounded px-2 py-1 text-xs text-stone-100"
                        >
                          {OUTLETS.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      ) : (
                        item.outlet
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canModify ? (
                        isEditing ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(item)}
                              aria-label="Simpan perubahan"
                              className="p-1 text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Batal edit"
                              className="p-1 text-stone-400 hover:text-stone-200 transition-colors cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              aria-label={`Edit ${item.fullName}`}
                              className="p-1 text-stone-500 hover:text-amber-400 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteManPower(item)}
                              aria-label={`Hapus ${item.fullName}`}
                              className="p-1 text-stone-500 hover:text-red-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )
                      ) : (
                        <span className="text-stone-600">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
