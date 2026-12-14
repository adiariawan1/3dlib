import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MainLayout } from './component/MainLayout';
import { HomePage } from './pages/HomePage';
import { SellerDashboardPage } from './pages/SellerDashboardPage';
import { MyLibraryPage } from './pages/MyLibraryPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { NotFoundPage } from './pages/NotFoundPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<MainLayout />}>
          <Route index element={<HomePage />} />
          <Route path="studio" element={<SellerDashboardPage />} />
          <Route path="studio/:section" element={<SellerDashboardPage />} />
          <Route path="library" element={<MyLibraryPage />} />
          <Route path="admin" element={<AdminDashboardPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
