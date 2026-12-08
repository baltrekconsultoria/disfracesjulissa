import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { comercialQaEnabled } from '@/lib/comercial/qaFlag';
vi.mock('@/components/layout/AppLayout',()=>({default:({children}:{children:React.ReactNode})=><div>{children}</div>}));
const state=vi.hoisted(()=>({admin:true}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({session:{},isAdmin:state.admin,role:state.admin?'admin':'usuario',loading:false})}));
vi.mock('@/hooks/usePermissions',()=>({usePermissions:()=>({loading:false,hasPermission:()=>true})}));
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import ComercialQa from '@/pages/ComercialQa';
describe('prototipo comercial aislado',()=>{
 it('flag requiere desarrollo, opt-in explícito y backend local',()=>{expect(comercialQaEnabled(false,'true','http://127.0.0.1:54321')).toBe(false);expect(comercialQaEnabled(true,undefined,'http://localhost:54321')).toBe(false);expect(comercialQaEnabled(true,'true','https://remote.example')).toBe(false);expect(comercialQaEnabled(true,'true','http://127.0.0.1:54321')).toBe(true)});
 it('busca, filtra y modifica datos ficticios en memoria',()=>{render(<ComercialQa/>);fireEvent.change(screen.getByLabelText('Buscar cliente'),{target:{value:'Bruno'}});expect(screen.getByRole('button',{name:/Bruno/})).toBeTruthy();expect(screen.queryByRole('button',{name:/Alba/})).toBeNull();fireEvent.click(screen.getByRole('button',{name:/Bruno/}));fireEvent.change(screen.getByLabelText('Cumpleaños DD/MM'),{target:{value:'29/02'}});fireEvent.click(screen.getByRole('button',{name:'Guardar cumpleaños simulado'}));expect(screen.getByText('Cumpleaños: 29/02')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Registrar aceptación simulada'}));expect(screen.getByText('Consentimiento simulado: Aceptado')).toBeTruthy()});
 it('bloquea la ruta a usuario sin permiso admin',()=>{state.admin=false;render(<MemoryRouter initialEntries={['/comercial-qa']}><Routes><Route path="/comercial-qa" element={<ProtectedRoute requireAdmin><ComercialQa/></ProtectedRoute>}/><Route path="/" element={<p>Acceso denegado</p>}/></Routes></MemoryRouter>);expect(screen.getByText('Acceso denegado')).toBeTruthy();state.admin=true});
});
