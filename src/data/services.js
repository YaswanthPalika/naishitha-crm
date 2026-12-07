// Every business operation the screens can call. With the live database (VITE_API_URL set) each call is
// sent to the server, which checks who is signed in and runs the same rules from serviceImpl.js there.
// Without it the rules run here in the browser on the demo data.

import * as impl from './serviceImpl';
import { REMOTE, call, saveSession, savedUser } from './remote';

const remote = (name) => async (...args) => (await call('service', { name, args: args.map(strip) })).result;
// The signed-in user is never trusted from the browser: the server uses its own copy.
const strip = (a) => (a && typeof a === 'object' && 'role' in a && 'username' in a ? { id: a.id } : a);
const pick = (name) => (REMOTE ? remote(name) : impl[name]);

export const login = REMOTE ? async (username, password) => call('login', { username, password }) : impl.login;
export const changePassword = REMOTE
  ? async (_user, current, next) => {
      const res = await call('changePassword', { current, next });
      saveSession(res.token, savedUser()); // other devices are signed out; this one carries on
      return res.result;
    }
  : impl.changePassword;
export const resetDemoData = REMOTE
  ? async () => {
      throw new Error('Resetting data is switched off on the live system.');
    }
  : impl.resetDemoData;

export const createBranch = pick('createBranch');
export const updateBranch = pick('updateBranch');
export const setBranchActive = pick('setBranchActive');
export const createUser = pick('createUser');
export const updateUser = pick('updateUser');
export const setUserActive = pick('setUserActive');
export const setTodaysRates = pick('setTodaysRates');
export const setRateForDate = pick('setRateForDate');
export const findCustomersByMobile = pick('findCustomersByMobile');
export const updateCustomer = pick('updateCustomer');
export const setCustomerStatus = pick('setCustomerStatus');
export const blacklistCustomer = pick('blacklistCustomer');
export const removeFromBlacklist = pick('removeFromBlacklist');
export const saveWalkIn = pick('saveWalkIn');
export const createEstimate = pick('createEstimate');
export const cancelEstimate = pick('cancelEstimate');
export const convertEstimate = pick('convertEstimate');
export const cancelTransaction = pick('cancelTransaction');
export const saveLead = pick('saveLead');
export const logLeadCall = pick('logLeadCall');
export const updateEnquiry = pick('updateEnquiry');
export const createRenewal = pick('createRenewal');
export const decideRenewal = pick('decideRenewal');
export const closeRenewal = pick('closeRenewal');
export const moveRenewalToRecovery = pick('moveRenewalToRecovery');
export const createRecovery = pick('createRecovery');
export const recordRecovery = pick('recordRecovery');
export const updateRecovery = pick('updateRecovery');
export const openRegister = pick('openRegister');
export const updateOpening = pick('updateOpening');
export const addManualCash = pick('addManualCash');
export const closeRegister = pick('closeRegister');
export const signIn = pick('signIn');
export const signOut = pick('signOut');
export const sendMessage = pick('sendMessage');
export const markMessageRead = pick('markMessageRead');
export const createSale = pick('createSale');
export const changeSaleModel = pick('changeSaleModel');
export const discardSale = pick('discardSale');
export const saveSale = pick('saveSale');
export const submitSale = pick('submitSale');
export const decideSale = pick('decideSale');
export const billSale = pick('billSale');
export const advancePledgeStage = pick('advancePledgeStage');
export const approveAndRecordPayment = pick('approveAndRecordPayment');
export const recordDispatch = pick('recordDispatch');
export const closeBill = pick('closeBill');
export const saveOrnament = pick('saveOrnament');
export const saveCompanySettings = pick('saveCompanySettings');
