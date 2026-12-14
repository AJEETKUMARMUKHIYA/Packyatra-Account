import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PersonAddOutlinedIcon from '@mui/icons-material/PersonAddOutlined';
import LockResetOutlinedIcon from '@mui/icons-material/LockResetOutlined';
import AddModeratorOutlinedIcon from '@mui/icons-material/AddModeratorOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { api, extractErrorMessage } from '../lib/api.ts';
import { useAuth, type RoleDefinition, type RoleName } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

interface UserRow {
  id: number;
  username: string;
  email: string;
  displayName: string;
  roleName: RoleName;
  isActive: boolean;
  uid: string | null;
  hasPassword: boolean;
  lastLoginDate: string | null;
}

interface AuditLogRow {
  id: number;
  entityType: string;
  entityId: string;
  action: string;
  actorEmail: string;
  actorRole: string;
  details: string;
  createdDate: string;
}

interface RoleFormState {
  id?: number;
  name: string;
  description: string;
  isSystem: boolean;
  canEditBookings: boolean;
  canDeleteBookings: boolean;
  canManagePayments: boolean;
  canManageTax: boolean;
  canManageSettingsAndUsers: boolean;
}

const EMPTY_ROLE_FORM: RoleFormState = {
  name: '',
  description: '',
  isSystem: false,
  canEditBookings: false,
  canDeleteBookings: false,
  canManagePayments: false,
  canManageTax: false,
  canManageSettingsAndUsers: false,
};

export const UserManagementPage: React.FC = () => {
  const { canManageSettingsAndUsers, refreshRoles } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState(0);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [roleName, setRoleName] = useState<RoleName>('Operations');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [roleForm, setRoleForm] = useState<RoleFormState>(EMPTY_ROLE_FORM);
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uRes, aRes] = await Promise.all([api.get('/users'), api.get('/audit-logs')]);
      setUsers(uRes.data.users || []);
      const fetchedRoles: RoleDefinition[] = uRes.data.roles || [];
      setRoles(fetchedRoles);
      if (fetchedRoles.length > 0 && !fetchedRoles.some((r) => r.name === roleName)) {
        setRoleName(fetchedRoles[0].name);
      }
      setAuditLogs(aRes.data.items || []);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to load user management data.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageSettingsAndUsers) loadData();
  }, [canManageSettingsAndUsers]);

  if (!canManageSettingsAndUsers) {
    return <Alert severity="error">Only Administrators can access User & Role Management.</Alert>;
  }

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const cleanUsername = username.trim().toLowerCase();
    try {
      await api.post('/users', {
        username: cleanUsername,
        email: email.trim() || undefined,
        displayName: displayName.trim() || undefined,
        roleName,
        password,
      });
      showToast(`Internal user "${cleanUsername}" provisioned with ${roleName} role.`, 'success');
      setAddOpen(false);
      setUsername('');
      setEmail('');
      setDisplayName('');
      setPassword('');
      await loadData();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to add user.'));
    } finally {
      setSaving(false);
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    setResetError(null);
    try {
      await api.put(`/users/${resetTarget.id}`, { password: resetPassword });
      showToast(`Login password updated for ${resetTarget.username || resetTarget.email}.`, 'success');
      setResetTarget(null);
      setResetPassword('');
      await loadData();
    } catch (err) {
      setResetError(extractErrorMessage(err, 'Failed to update user password.'));
    } finally {
      setResetting(false);
    }
  };

  const handleRoleChange = async (user: UserRow, newRole: RoleName) => {
    try {
      await api.put(`/users/${user.id}`, { roleName: newRole });
      showToast(`Updated ${user.username || user.email} role to ${newRole}.`, 'success');
      await loadData();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update user role.'), 'error');
    }
  };

  const handleToggleActive = async (user: UserRow) => {
    try {
      await api.put(`/users/${user.id}`, { isActive: !user.isActive });
      showToast(`${user.username || user.email} ${!user.isActive ? 'activated' : 'deactivated'}.`, 'success');
      await loadData();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update status.'), 'error');
    }
  };

  const openCreateRole = () => {
    setRoleForm(EMPTY_ROLE_FORM);
    setRoleError(null);
    setRoleDialogOpen(true);
  };

  const openEditRole = (role: RoleDefinition) => {
    setRoleForm({
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      canEditBookings: role.canEditBookings,
      canDeleteBookings: role.canDeleteBookings,
      canManagePayments: role.canManagePayments,
      canManageTax: role.canManageTax,
      canManageSettingsAndUsers: role.canManageSettingsAndUsers,
    });
    setRoleError(null);
    setRoleDialogOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoleSaving(true);
    setRoleError(null);
    try {
      if (roleForm.id) {
        await api.put(`/roles/${roleForm.id}`, {
          name: roleForm.isSystem ? undefined : roleForm.name,
          description: roleForm.description,
          canEditBookings: roleForm.canEditBookings,
          canDeleteBookings: roleForm.canDeleteBookings,
          canManagePayments: roleForm.canManagePayments,
          canManageTax: roleForm.canManageTax,
          canManageSettingsAndUsers: roleForm.canManageSettingsAndUsers,
        });
        showToast(`Role "${roleForm.name}" updated.`, 'success');
      } else {
        await api.post('/roles', {
          name: roleForm.name,
          description: roleForm.description,
          canEditBookings: roleForm.canEditBookings,
          canDeleteBookings: roleForm.canDeleteBookings,
          canManagePayments: roleForm.canManagePayments,
          canManageTax: roleForm.canManageTax,
          canManageSettingsAndUsers: roleForm.canManageSettingsAndUsers,
        });
        showToast(`Custom role "${roleForm.name}" created and ready for login.`, 'success');
        setRoleName(roleForm.name.trim());
      }
      setRoleDialogOpen(false);
      await Promise.all([loadData(), refreshRoles()]);
    } catch (err) {
      setRoleError(extractErrorMessage(err, 'Failed to save role.'));
    } finally {
      setRoleSaving(false);
    }
  };

  const handleDeleteRole = async (role: RoleDefinition) => {
    try {
      await api.delete(`/roles/${role.id}`);
      showToast(`Custom role "${role.name}" deleted.`, 'success');
      await Promise.all([loadData(), refreshRoles()]);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete role.'), 'error');
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Paper sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
            Role-Based Access Control (RBAC)
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Create custom staff roles with module-level permissions, assign roles to users, and manage login passwords.
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          <Button variant="outlined" startIcon={<AddModeratorOutlinedIcon />} onClick={openCreateRole}>
            Create Role
          </Button>
          <Button variant="contained" startIcon={<PersonAddOutlinedIcon />} onClick={() => setAddOpen(true)}>
            Provision Staff User
          </Button>
        </Box>
      </Paper>

      <Paper sx={{ overflow: 'hidden' }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: '1px solid #E2E8F0', px: 2 }}>
          <Tab label={`Registered Users (${users.length})`} />
          <Tab label={`Roles & Permissions (${roles.length})`} />
          <Tab label={`Audit Trail (${auditLogs.length})`} />
        </Tabs>

        {tab === 0 && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Username</TableCell>
                  <TableCell>Display Name</TableCell>
                  <TableCell>Email Address</TableCell>
                  <TableCell>Assigned Role</TableCell>
                  <TableCell>Auth Methods</TableCell>
                  <TableCell>Last Login</TableCell>
                  <TableCell align="center">Active</TableCell>
                  <TableCell align="right">Password</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={8}><Skeleton height={24} /></TableCell>
                    </TableRow>
                  ))
                ) : (
                  users.map((u) => {
                    const methods: string[] = [];
                    if (u.hasPassword) methods.push('Password');
                    if (u.uid) methods.push('Google');
                    return (
                      <TableRow key={u.id} hover>
                        <TableCell className="font-mono-num" sx={{ fontWeight: 600 }}>
                          {u.username}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 500 }}>{u.displayName}</TableCell>
                        <TableCell className="font-mono-num" sx={{ color: 'text.secondary' }}>{u.email}</TableCell>
                        <TableCell>
                          <Select
                            size="small"
                            value={u.roleName}
                            onChange={(e) => handleRoleChange(u, e.target.value)}
                            sx={{ minWidth: 160 }}
                          >
                            {roles.map((r) => (
                              <MenuItem key={r.id} value={r.name}>
                                {r.name}
                              </MenuItem>
                            ))}
                          </Select>
                        </TableCell>
                        <TableCell sx={{ color: methods.length > 0 ? '#16A34A' : '#64748B' }}>
                          {methods.length > 0 ? methods.join(' + ') : 'Pending first sign-in'}
                        </TableCell>
                        <TableCell className="font-mono-num" sx={{ whiteSpace: 'nowrap', color: 'text.secondary' }}>
                          {u.lastLoginDate ? new Date(u.lastLoginDate).toLocaleString('en-IN') : '—'}
                        </TableCell>
                        <TableCell align="center">
                          <Switch checked={u.isActive} onChange={() => handleToggleActive(u)} size="small" />
                        </TableCell>
                        <TableCell align="right">
                          <Tooltip title={u.hasPassword ? 'Reset Login Password' : 'Set Login Password'}>
                            <IconButton
                              size="small"
                              color="primary"
                              onClick={() => {
                                setResetTarget(u);
                                setResetPassword('');
                                setResetError(null);
                              }}
                            >
                              <LockResetOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {tab === 1 && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Role Name</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell align="center">Bookings & MIS</TableCell>
                  <TableCell align="center">Delete</TableCell>
                  <TableCell align="center">Payments</TableCell>
                  <TableCell align="center">GST & TDS</TableCell>
                  <TableCell align="center">Admin Panel</TableCell>
                  <TableCell align="right">Users</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {roles.map((r) => (
                  <TableRow key={r.id} hover>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{r.name}</TableCell>
                    <TableCell sx={{ color: r.isSystem ? '#475569' : '#1D4ED8', fontWeight: 500 }}>
                      {r.isSystem ? 'System' : 'Custom'}
                    </TableCell>
                    <TableCell sx={{ color: 'text.secondary', maxWidth: 300 }}>{r.description}</TableCell>
                    <TableCell align="center" sx={{ color: r.canEditBookings ? '#16A34A' : '#94A3B8', fontWeight: 600 }}>
                      {r.canEditBookings ? 'Yes' : '—'}
                    </TableCell>
                    <TableCell align="center" sx={{ color: r.canDeleteBookings ? '#16A34A' : '#94A3B8', fontWeight: 600 }}>
                      {r.canDeleteBookings ? 'Yes' : '—'}
                    </TableCell>
                    <TableCell align="center" sx={{ color: r.canManagePayments ? '#16A34A' : '#94A3B8', fontWeight: 600 }}>
                      {r.canManagePayments ? 'Yes' : '—'}
                    </TableCell>
                    <TableCell align="center" sx={{ color: r.canManageTax ? '#16A34A' : '#94A3B8', fontWeight: 600 }}>
                      {r.canManageTax ? 'Yes' : '—'}
                    </TableCell>
                    <TableCell align="center" sx={{ color: r.canManageSettingsAndUsers ? '#16A34A' : '#94A3B8', fontWeight: 600 }}>
                      {r.canManageSettingsAndUsers ? 'Yes' : '—'}
                    </TableCell>
                    <TableCell align="right" className="font-mono-num">
                      {r.userCount ?? 0}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="Edit Role Permissions">
                        <IconButton size="small" color="primary" onClick={() => openEditRole(r)}>
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {!r.isSystem && (
                        <Tooltip title="Delete Custom Role">
                          <IconButton size="small" color="error" onClick={() => handleDeleteRole(r)}>
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {tab === 2 && (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Timestamp</TableCell>
                  <TableCell>Actor</TableCell>
                  <TableCell>Role</TableCell>
                  <TableCell>Module</TableCell>
                  <TableCell>Action</TableCell>
                  <TableCell>Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {auditLogs.map((l) => (
                  <TableRow key={l.id} hover>
                    <TableCell className="font-mono-num" sx={{ whiteSpace: 'nowrap' }}>
                      {new Date(l.createdDate).toLocaleString('en-IN')}
                    </TableCell>
                    <TableCell>{l.actorEmail}</TableCell>
                    <TableCell>{l.actorRole}</TableCell>
                    <TableCell>{l.entityType}</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>{l.action}</TableCell>
                    <TableCell>{l.details}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Provision User Modal */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Provision Internal Staff User</DialogTitle>
        <form onSubmit={handleAddUser}>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Grid container spacing={2}>
              <Grid size={12}>
                <TextField
                  label="Username"
                  type="text"
                  fullWidth
                  size="small"
                  required
                  placeholder="e.g. rahul.ops"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  helperText="Lowercase letters, numbers, dot, underscore, or hyphen (min 3 chars)"
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  label="Full Name"
                  fullWidth
                  size="small"
                  placeholder="e.g. Rahul Sharma"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </Grid>
              <Grid size={12}>
                <FormControl fullWidth size="small">
                  <InputLabel>Role</InputLabel>
                  <Select label="Role" value={roleName} onChange={(e) => setRoleName(e.target.value)}>
                    {roles.map((r) => (
                      <MenuItem key={r.id} value={r.name}>
                        {r.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={12}>
                <TextField
                  label="Login Password (min 6 chars)"
                  type="password"
                  fullWidth
                  size="small"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  helperText="Staff member signs in directly using this username and password"
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  label="Email Address (Optional)"
                  type="email"
                  fullWidth
                  size="small"
                  placeholder="Optional — leave blank for internal ID"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2, justifyContent: 'space-between' }}>
            <Button
              size="small"
              onClick={() => {
                setAddOpen(false);
                openCreateRole();
              }}
            >
              + Create New Role
            </Button>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button onClick={() => setAddOpen(false)} color="inherit">Cancel</Button>
              <Button type="submit" variant="contained" disabled={saving}>
                {saving ? 'Provisioning...' : 'Provision User'}
              </Button>
            </Box>
          </DialogActions>
        </form>
      </Dialog>

      {/* Create / Edit Role Modal */}
      <Dialog open={roleDialogOpen} onClose={() => setRoleDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>
          {roleForm.id ? `Edit Role: ${roleForm.name}` : 'Create Custom Role'}
        </DialogTitle>
        <form onSubmit={handleSaveRole}>
          <DialogContent dividers>
            {roleError && <Alert severity="error" sx={{ mb: 2 }}>{roleError}</Alert>}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="Role Name"
                size="small"
                fullWidth
                required
                disabled={roleForm.isSystem}
                placeholder="e.g. Branch Manager, Audit Officer, Dispatch Lead"
                value={roleForm.name}
                onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))}
                helperText={
                  roleForm.isSystem
                    ? 'Built-in system role names are fixed; permissions remain configurable.'
                    : 'Permissions apply automatically when assigned staff sign in with their username.'
                }
              />

              <TextField
                label="Description"
                size="small"
                fullWidth
                required
                placeholder="Summarize what this role manages in PackYatra Accounting"
                value={roleForm.description}
                onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
              />

              <Box sx={{ pt: 1, borderTop: '1px solid #E2E8F0' }}>
                <Typography variant="caption" sx={{ fontWeight: 600, color: '#334155', display: 'block', mb: 1 }}>
                  Module Permissions
                </Typography>

                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        disabled={roleForm.isSystem && roleForm.name === 'Admin'}
                        checked={roleForm.canEditBookings}
                        onChange={(e) => setRoleForm((f) => ({ ...f, canEditBookings: e.target.checked }))}
                      />
                    }
                    label="Bookings & Revenue MIS (Create, edit bookings, vendors & Excel import)"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        disabled={roleForm.isSystem && roleForm.name === 'Admin'}
                        checked={roleForm.canDeleteBookings}
                        onChange={(e) => setRoleForm((f) => ({ ...f, canDeleteBookings: e.target.checked }))}
                      />
                    }
                    label="Delete Records (Soft-delete bookings & deactivate vendors)"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        disabled={roleForm.isSystem && roleForm.name === 'Admin'}
                        checked={roleForm.canManagePayments}
                        onChange={(e) => setRoleForm((f) => ({ ...f, canManagePayments: e.target.checked }))}
                      />
                    }
                    label="Token & Vendor Payments (Record & settle customer advances and vendor payouts)"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        disabled={roleForm.isSystem && roleForm.name === 'Admin'}
                        checked={roleForm.canManageTax}
                        onChange={(e) => setRoleForm((f) => ({ ...f, canManageTax: e.target.checked }))}
                      />
                    }
                    label="GST & TDS Compliance (Log GST remittances & TDS deposit challans)"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        disabled={roleForm.isSystem && roleForm.name === 'Admin'}
                        checked={roleForm.canManageSettingsAndUsers}
                        onChange={(e) =>
                          setRoleForm((f) => ({ ...f, canManageSettingsAndUsers: e.target.checked }))
                        }
                      />
                    }
                    label="Administration Panel (Create roles, provision users & update settings)"
                  />
                </Box>
              </Box>
            </Box>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setRoleDialogOpen(false)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={roleSaving}>
              {roleSaving ? 'Saving Role...' : roleForm.id ? 'Save Role Changes' : 'Create Role'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* Reset User Password Modal */}
      <Dialog open={Boolean(resetTarget)} onClose={() => setResetTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>
          {resetTarget?.hasPassword ? 'Reset User Password' : 'Set Login Password'}
        </DialogTitle>
        <form onSubmit={handleResetUserPassword}>
          <DialogContent dividers>
            {resetError && <Alert severity="error" sx={{ mb: 2 }}>{resetError}</Alert>}
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Account: <strong>{resetTarget?.username || resetTarget?.email}</strong> ({resetTarget?.roleName})
            </Typography>
            <TextField
              label="New Password (min 6 chars)"
              type="password"
              fullWidth
              size="small"
              required
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setResetTarget(null)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={resetting}>
              {resetting ? 'Saving...' : 'Save Password'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
};
