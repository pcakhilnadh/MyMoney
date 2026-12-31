import { NavMemory } from '@/nav/NavMemory'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import AddExpense from './pages/AddExpense'
import Budgets from './pages/Budgets'
import GroupDetail from './pages/GroupDetail'
import Groups from './pages/Groups'
import Home from './pages/Home'
import SettingsAccounts from './pages/SettingsAccounts'
import SettingsCategories from './pages/SettingsCategories'
import Insights from './pages/Insights'
import Login from './pages/Login'
import { DeleteAccount, PrivacyPolicy } from './pages/Legal'
import Review from './pages/Review'
import ReviewDetail from './pages/ReviewDetail'
import Transactions from './pages/Transactions'
import TransactionDetail from './pages/TransactionDetail'
import Mcp from './pages/Mcp'
import Feedback from './pages/Feedback'
import OwnerDashboard from './pages/OwnerDashboard'
import { RequireFeature, RequireOwner } from './account/entitlements'
import Welcome, { BreathingScreen } from './pages/Welcome'
import Settings from './pages/Settings'
import CurrencySettings from './pages/CurrencySettings'
import Layout from './components/Layout'
import PublicLayout from './components/PublicLayout'
import { lastHome } from './components/apps'
import { AppToasts } from './components/AppToasts'
import AccountDetail from './pages/AccountDetail'
import BudgetCategoryDetail from './pages/BudgetCategoryDetail'
import BudgetAllocation from './pages/BudgetAllocation'
import BudgetEditor from './pages/BudgetEditor'
import CategoryEdit from './pages/CategoryEdit'
import FoodHome from './pages/FoodHome'
import FoodLog from './pages/FoodLog'
import { FoodDataProvider } from './food/FoodDataProvider'
import { FoodDiary, FoodInsights, FoodProfile } from './pages/FoodSections'
import { PlateProvider } from './plate/PlateProvider'
import PlateToday from './pages/plate/Today'
import PlatePlan from './pages/plate/Plan'
import PlateCart from './pages/plate/Cart'
import PlateKitchens from './pages/plate/Kitchens'
import PlateKitchenSettings from './pages/plate/KitchenSettings'
import PlateIdeas from './pages/plate/Ideas'
import { CurrencyProvider } from './money/CurrencyContext'
import { NotificationsProvider } from './notifications/NotificationsProvider'

function Protected() {
  const { user, ready } = useAuth()
  if (!ready) return <BreathingScreen />
  if (!user) return <Navigate to="/login" replace />
  return (
    <NotificationsProvider>
      <Outlet />
    </NotificationsProvider>
  )
}

function LegacyMoneyRedirect() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={{ pathname: `/money${pathname}`, search, hash }} replace />
}

/** The profile has no page of its own: it opens in the top bar. */
function OpenProfile() {
  return <Navigate to={lastHome()} state={{ panel: 'personal' }} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <NavMemory />
      <CurrencyProvider>
        <AppToasts />
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<PublicLayout />}>
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/mcp" element={<Mcp />} />
            <Route path="/delete-account" element={<DeleteAccount />} />
          </Route>
          {/* Its first address. */}
          <Route path="/connectors" element={<Navigate to="/mcp" replace />} />
          <Route element={<Protected />}>
            <Route index element={<Navigate to="/money/home" replace />} />
            <Route path="/welcome" element={<Welcome />} />
            <Route path="/personal" element={<OpenProfile />} />
            <Route path="/home" element={<LegacyMoneyRedirect />} />
            <Route path="/transactions/*" element={<LegacyMoneyRedirect />} />
            <Route path="/expenses/*" element={<LegacyMoneyRedirect />} />
            <Route path="/insights" element={<LegacyMoneyRedirect />} />
            <Route path="/budgets/*" element={<LegacyMoneyRedirect />} />
            <Route path="/settings/*" element={<LegacyMoneyRedirect />} />
            <Route path="/accounts/*" element={<LegacyMoneyRedirect />} />
            <Route path="/groups/*" element={<LegacyMoneyRedirect />} />
            <Route element={<Layout app="money" />}>
              <Route path="/money" element={<Navigate to="/money/home" replace />} />
              <Route path="/money/home" element={<Home />} />
              <Route path="/money/settings" element={<Settings />} />
              <Route path="/money/settings/currency" element={<CurrencySettings />} />
              <Route path="/money/transactions" element={<Transactions />} />
              <Route path="/money/transactions/:transactionId" element={<TransactionDetail />} />
              <Route path="/money/review" element={<Review />} />
              <Route path="/money/review/:suggestionId" element={<ReviewDetail />} />
              <Route path="/money/expenses/new" element={<AddExpense />} />
              <Route path="/money/insights" element={<Insights />} />
              <Route path="/money/budgets" element={<Budgets />} />
              <Route path="/money/budgets/allocate" element={<BudgetAllocation />} />
              <Route path="/money/budgets/edit" element={<BudgetEditor />} />
              <Route
                path="/money/budgets/categories/:categoryId"
                element={<BudgetCategoryDetail />}
              />
              <Route path="/money/budgets/categories/:categoryId/edit" element={<CategoryEdit />} />
              {/* The same pages, opened from Settings › Categories. */}
              <Route path="/money/categories/:categoryId" element={<BudgetCategoryDetail />} />
              <Route path="/money/categories/:categoryId/edit" element={<CategoryEdit />} />
              <Route path="/money/settings/accounts" element={<SettingsAccounts />} />
              <Route path="/money/accounts/:accountId" element={<AccountDetail />} />
              <Route path="/money/settings/categories" element={<SettingsCategories />} />
              <Route path="/money/groups" element={<Groups />} />
              <Route path="/money/groups/:groupId" element={<GroupDetail />} />
            </Route>
            <Route
              element={
                <RequireFeature feature="food">
                  <FoodDataProvider>
                    <Layout app="food" />
                  </FoodDataProvider>
                </RequireFeature>
              }
            >
              <Route path="/food" element={<Navigate to="/food/home" replace />} />
              <Route path="/food/home" element={<FoodHome />} />
              <Route path="/food/diary" element={<FoodDiary />} />
              <Route path="/food/add" element={<FoodLog />} />
              <Route path="/food/insights" element={<FoodInsights />} />
              <Route path="/food/profile" element={<FoodProfile />} />
              <Route path="/food/*" element={<Navigate to="/food/home" replace />} />
            </Route>
            <Route
              element={
                <RequireFeature feature="plate">
                  <PlateProvider>
                    <Layout app="plate" />
                  </PlateProvider>
                </RequireFeature>
              }
            >
              <Route path="/plate" element={<Navigate to="/plate/today" replace />} />
              <Route path="/plate/today" element={<PlateToday />} />
              <Route path="/plate/plan" element={<PlatePlan />} />
              <Route path="/plate/cravings" element={<PlateIdeas />} />
              <Route path="/plate/ideas" element={<Navigate to="/plate/cravings" replace />} />
              <Route path="/plate/cart" element={<PlateCart />} />
              <Route path="/plate/kitchens" element={<PlateKitchens />} />
              <Route path="/plate/kitchens/:kitchenId" element={<PlateKitchenSettings />} />
              <Route path="/plate/*" element={<Navigate to="/plate/today" replace />} />
            </Route>
            <Route element={<Layout app="shared" />}>
              <Route path="/personal/feedback" element={<Feedback />} />
              <Route
                path="/personal/dashboard"
                element={
                  <RequireOwner>
                    <OwnerDashboard />
                  </RequireOwner>
                }
              />
            </Route>
          </Route>
        </Routes>
      </CurrencyProvider>
    </BrowserRouter>
  )
}
