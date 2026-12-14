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
  Grid,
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
  Typography,
} from '@mui/material';
import PersonAddOutlinedIcon from '@mui/icons-material/PersonAddOutlined';
import { api, extractErrorMessage } from '../lib/api.ts';
import { useAuth, type RoleName } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

interface UserRow {
  id: number;
  email: string;
  displayName: string;
  roleName: RoleName;
  isActive: boolean;
  uid: string | null;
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

export const UserManagementPage: React.FC = () => {
  const { canManageSettingsAndUsers } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState(0);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [roleName, setRoleName] = useState<RoleName>('Operations');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uRes, aRes] = await Promise.all([api.get('/users'), api.get('/audit-logs')]);
      setUsers(uRes.data.users || []);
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
    return <Alert severity="error">Only Administrators can access User Management.</Alert>;
  }

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/users', { email, displayName, roleName });
      showToast(`User ${email} provisioned with ${roleName} role.`, 'success');
      setAddOpen(false);
      setEmail('');
      setDisplayName('');
      loadData();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to add user.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (user: UserRow, newRole: RoleName) => {
    try {
      await api.put(`/users/${user.id}`, { roleName: newRole });
      showToast(`Updated ${user.email} role to ${newRole}.`, 'success');
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update user role.'), 'error');
    }
  };

  const handleToggleActive = async (user: UserRow) => {
    try {
      await api.put(`/users/${user.id}`, { isActive: !user.isActive });
      showToast(`${user.email} ${!user.isActive ? 'activated' : 'deactivated'}.`, 'success');
      loadData();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to update status.'), 'error');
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
            Admin (Full Access) · Accountant (GST, TDS, Payments, Reports) · Operations (Bookings, MIS) · Viewer (Read-only)
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<PersonAddOutlinedIcon />} onClick={() => setAddOpen(true)}>
          Provision Staff User
        </Button>
      </Paper>

      <Paper sx={{ overflow: 'hidden' }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: '1px solid #E2E8F0', px: 2 }}>
          <Tab label={`Registered Users (${users.length})`} />
          <Tab label={`Audit Trail (${auditLogs.length})`} />
        </Tabs>

        {tab === 0 ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Display Name</TableCell>
                  <TableCell>Email Address</TableCell>
                  <TableCell>Assigned Role</TableCell>
                  <TableCell>Sign-In Status</TableCell>
                  <TableCell align="center">Active</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}><Skeleton height={24} /></TableCell>
                    </TableRow>
                  ))
                ) : (
                  users.map((u) => (
                    <TableRow key={u.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{u.displayName}</TableCell>
                      <TableCell className="font-mono-num">{u.email}</TableCell>
                      <TableCell>
                        <Select
                          size="small"
                          value={u.roleName}
                          onChange={(e) => handleRoleChange(u, e.target.value as RoleName)}
                          sx={{ minWidth: 140 }}
                        >
                          <MenuItem value="Admin">Admin</MenuItem>
                          <MenuItem value="Accountant">Accountant</MenuItem>
                          <MenuItem value="Operations">Operations</MenuItem>
                          <MenuItem value="Viewer">Viewer</MenuItem>
                        </Select>
                      </TableCell>
                      <TableCell sx={{ color: u.uid ? '#16A34A' : '#64748B' }}>
                        {u.uid ? 'Verified' : 'Pending first Google sign-in'}
                      </TableCell>
                      <TableCell align="center">
                        <Switch checked={u.isActive} onChange={() => handleToggleActive(u)} size="small" />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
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

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Provision Staff User</DialogTitle>
        <form onSubmit={handleAddUser}>
          <DialogContent dividers>
            {formError && <Alert severity="error" sx={{ mb: 2 }}>{formError}</Alert>}
            <Grid container spacing={2}>
              <Grid size={12}>
                <TextField label="Google Email Address" type="email" fullWidth size="small" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Grid>
              <Grid size={12}>
                <TextField label="Full Name" fullWidth size="small" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              </Grid>
              <Grid size={12}>
                <FormControl fullWidth size="small">
                  <InputLabel>Role</InputLabel>
                  <Select label="Role" value={roleName} onChange={(e) => setRoleName(e.target.value as RoleName)}>
                    <MenuItem value="Admin">Admin</MenuItem>
                    <MenuItem value="Accountant">Accountant</MenuItem>
                    <MenuItem value="Operations">Operations</MenuItem>
                    <MenuItem value="Viewer">Viewer</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button onClick={() => setAddOpen(false)} color="inherit">Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>Provision User</Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
};
