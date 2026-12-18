import React from 'react';
import './Productos.css';
import useProductosLogic from './useProductosLogic';
import ProductForm from './ProductForm';
import ProductTable from './ProductTable';
import SearchFilters from './SearchFilters';
import ProductExistsModal from './ProductExistsModal';
import useSearchRefocus from './useSearchRefocus';
import { getCurrentUser } from '../auth';

const Productos = () => {
    const canManageProducts = getCurrentUser()?.role === 'admin';
    const {
        productos,
        searchTerm,
        setSearchTerm,
        showLowStock,
        setShowLowStock,
        showExpired,
        setShowExpired,
        showWarning,
        setShowWarning,
        form,
        isEditing,
        formMessage,
        showForm,
        setShowForm,
        handleChange,
        handleSubmit,
        handleEdit,
        handleDelete,
        handleClear,
        openCreateForm,
        handleSearchKeyDown,
        searchRef,
        isLoading,
        globalMessage,
        productExistsModal,
        handleModalResponse,
        closeModal,
        handleCodigoBlur // Nueva función añadida
    } = useProductosLogic();

    // Mantener el cursor en el buscador despues de usar botones, filtros o la tabla,
    // salvo mientras haya un formulario o modal abierto.
    useSearchRefocus(searchRef, !showForm && !productExistsModal.show, '.form-overlay, .modal-overlay');

    const enfocarBuscador = () => {
        window.requestAnimationFrame(() => {
            if (searchRef.current) searchRef.current.focus({ preventScroll: true });
        });
    };

    return (
        <div className="productos-container">
            <h1>Gestión de Productos</h1>
            
            {/* Modal de producto existente */}
            <ProductExistsModal
                show={productExistsModal.show}
                product={productExistsModal.product}
                context={productExistsModal.context}
                onResponse={handleModalResponse}
                onClose={() => {
                    const estabaEnFormulario = showForm;
                    closeModal();
                    if (!estabaEnFormulario) enfocarBuscador();
                }}
            />
            
            {/* Mensaje Global */}
            {globalMessage && (
                <div className={`global-message ${globalMessage.type}`}>
                    <span className="message-icon">
                        {globalMessage.type === 'success' && '✅'}
                        {globalMessage.type === 'error' && '❌'}
                        {globalMessage.type === 'warning' && '⚠️'}
                        {globalMessage.type === 'info' && 'ℹ️'}
                    </span>
                    {globalMessage.text}
                </div>
            )}
            
            {/* Loading Overlay */}
            {isLoading && (
                <div className="loading-overlay">
                    <div className="loading-spinner"></div>
                    <p>Procesando...</p>
                </div>
            )}
            
            {canManageProducts && <div className="button-group-top">
                <button 
                    onClick={() => {
                        closeModal();
                        if (showForm) {
                            setShowForm(false);
                            enfocarBuscador();
                        } else {
                            openCreateForm();
                        }
                    }}
                    disabled={isLoading}
                >
                    {showForm ? 'Ocultar Formulario' : 'Crear Nuevo Producto'}
                </button>
            </div>}

            {canManageProducts && showForm && (
                <ProductForm
                    form={form}
                    isEditing={isEditing}
                    formMessage={formMessage}
                    handleChange={handleChange}
                    handleSubmit={handleSubmit}
                    handleClear={handleClear}
                    isLoading={isLoading}
                    handleCodigoBlur={handleCodigoBlur} 
                />
            )}

            <SearchFilters
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                showLowStock={showLowStock}
                setShowLowStock={setShowLowStock}
                showExpired={showExpired}
                setShowExpired={setShowExpired}
                showWarning={showWarning}
                setShowWarning={setShowWarning}
                searchRef={searchRef}
                handleSearchKeyDown={handleSearchKeyDown}
                isLoading={isLoading}
            />

            <ProductTable
                productos={productos}
                showLowStock={showLowStock}
                handleEdit={handleEdit}
                handleDelete={handleDelete}
                isLoading={isLoading}
                canManage={canManageProducts}
            />
        </div>
    );
};

export default Productos;