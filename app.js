// ==================== STORAGE MANAGER ====================
class StorageManager {
    constructor() {
        this.dbName = 'NotasProDB';
        this.dbVersion = 1;
        this.db = null;
        this.initDB();
    }

    async initDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                resolve(this.db);
            };
            
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains('notes')) {
                    const objectStore = db.createObjectStore('notes', { keyPath: 'id' });
                    objectStore.createIndex('pinned', 'pinned', { unique: false });
                    objectStore.createIndex('timestamp', 'timestamp', { unique: false });
                }
                if (!db.objectStoreNames.contains('history')) {
                    db.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
                }
            };
        });
    }

    async saveNote(note) {
        await this.ensureDB();
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['notes'], 'readwrite');
            const objectStore = transaction.objectStore('notes');
            const request = objectStore.put(note);
            
            request.onsuccess = () => {
                this.saveToLocalStorage();
                resolve(request.result);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async getAllNotes() {
        await this.ensureDB();
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['notes'], 'readonly');
            const objectStore = transaction.objectStore('notes');
            const request = objectStore.getAll();
            
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async getNote(id) {
        await this.ensureDB();
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['notes'], 'readonly');
            const objectStore = transaction.objectStore('notes');
            const request = objectStore.get(id);
            
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async deleteNote(id) {
        await this.ensureDB();
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['notes'], 'readwrite');
            const objectStore = transaction.objectStore('notes');
            const request = objectStore.delete(id);
            
            request.onsuccess = () => {
                this.saveToLocalStorage();
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    }

    saveToLocalStorage() {
        this.getAllNotes().then(notes => {
            localStorage.setItem('notesBackup', JSON.stringify(notes));
        });
    }

    async ensureDB() {
        if (!this.db) {
            await this.initDB();
        }
    }
}

// ==================== NOTE MANAGER ====================
class NoteManager {
    constructor() {
        this.storage = new StorageManager();
        this.currentNote = null;
        this.notes = [];
        this.autoSaveTimer = null;
        this.searchQuery = '';
        this.currentFilter = 'all';
    }

    async init() {
        await this.loadNotes();
        this.renderNotes();
    }

    async loadNotes() {
        this.notes = await this.storage.getAllNotes();
        this.notes.sort((a, b) => {
            if (a.pinned !== b.pinned) return b.pinned - a.pinned;
            return b.timestamp - a.timestamp;
        });
    }

    createNote() {
        const note = {
            id: Date.now().toString(),
            title: '',
            content: '',
            timestamp: Date.now(),
            lastModified: Date.now(),
            pinned: false,
            locked: false,
            pin: null,
            color: null,
            tags: [],
            favorite: false,
            reminder: null,
            wordCount: 0,
            charCount: 0,
            drawings: []
        };
        return note;
    }

    async saveNote(note) {
        note.lastModified = Date.now();
        note.wordCount = this.countWords(note.content);
        note.charCount = this.getTextPreview(note.content).length;
        
        await this.storage.saveNote(note);
        await this.loadNotes();
        this.renderNotes();
    }

    countWords(html) {
        const text = this.getTextPreview(html);
        return text.trim().split(/\s+/).filter(w => w.length > 0).length;
    }

    async deleteNote(id) {
        await this.storage.deleteNote(id);
        await this.loadNotes();
        this.renderNotes();
    }

    extractTags(content) {
        const tagRegex = /#(\w+)/g;
        const tags = [];
        let match;
        while ((match = tagRegex.exec(content)) !== null) {
            if (!tags.includes(match[1])) {
                tags.push(match[1]);
            }
        }
        return tags;
    }

    searchNotes(query) {
        this.searchQuery = query.toLowerCase();
        this.renderNotes();
    }

    filterNotes() {
        let filtered = this.notes;
        
        if (this.searchQuery) {
            filtered = filtered.filter(note => {
                const titleMatch = note.title.toLowerCase().includes(this.searchQuery);
                const contentMatch = note.content.toLowerCase().includes(this.searchQuery);
                const tagMatch = note.tags.some(tag => tag.toLowerCase().includes(this.searchQuery.replace('#', '')));
                const colorMatch = note.color && note.color.toLowerCase().includes(this.searchQuery);
                
                return titleMatch || contentMatch || tagMatch || colorMatch;
            });
        }
        
        if (this.currentFilter === 'favorites') {
            filtered = filtered.filter(n => n.favorite);
        } else if (this.currentFilter === 'locked') {
            filtered = filtered.filter(n => n.locked);
        }
        
        return filtered;
    }

    setFilter(filter) {
        this.currentFilter = filter;
        
        document.querySelectorAll('.filter-btn').forEach(btn => {
            if (btn.getAttribute('data-filter') === filter) {
                btn.className = 'filter-btn flex-shrink-0 inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-full bg-primary text-white border border-transparent transition-all active:scale-95';
            } else {
                btn.className = 'filter-btn flex-shrink-0 inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-full bg-surface-dark text-on-surface-secondary-dark hover:bg-gray-700 transition-all border border-gray-700 active:scale-95';
            }
        });
        
        this.renderNotes();
    }

    renderNotes() {
        const filteredNotes = this.filterNotes();
        const pinnedNotes = filteredNotes.filter(n => n.pinned);
        const regularNotes = filteredNotes.filter(n => !n.pinned);
        
        const pinnedSection = document.getElementById('pinnedSection');
        const pinnedList = document.getElementById('pinnedList');
        const notesList = document.getElementById('notesList');
        
        pinnedList.innerHTML = '';
        notesList.innerHTML = '';
        
        if (pinnedNotes.length === 0) {
            pinnedSection.classList.add('hidden');
        } else {
            pinnedSection.classList.remove('hidden');
            pinnedNotes.forEach((note, index) => {
                const card = this.createNoteCard(note);
                card.style.animationDelay = `${index * 50}ms`;
                card.classList.add('animate-slide-up');
                pinnedList.appendChild(card);
            });
        }
        
        if (regularNotes.length === 0 && !this.searchQuery) {
            notesList.innerHTML = `
                <div class="text-center py-16 animate-fade-in">
                    <span class="material-symbols-outlined text-6xl text-on-surface-secondary-dark opacity-30 mb-4 block">note_add</span>
                    <p class="text-on-surface-secondary-dark text-lg">No hay notas</p>
                    <p class="text-on-surface-secondary-dark text-sm mt-2">Toca el botón + para crear una</p>
                </div>
            `;
        } else if (regularNotes.length === 0 && this.searchQuery) {
            notesList.innerHTML = `
                <div class="text-center py-16 animate-fade-in">
                    <span class="material-symbols-outlined text-6xl text-on-surface-secondary-dark opacity-30 mb-4 block">search_off</span>
                    <p class="text-on-surface-secondary-dark text-lg">No se encontraron notas</p>
                </div>
            `;
        } else {
            regularNotes.forEach((note, index) => {
                const card = this.createNoteCard(note);
                card.style.animationDelay = `${index * 50}ms`;
                card.classList.add('animate-slide-up');
                notesList.appendChild(card);
            });
        }
    }

    createNoteCard(note) {
        const card = document.createElement('article');
        card.className = 'note-card bg-surface-dark rounded-lg p-4 cursor-pointer hover:bg-opacity-80 transition-all border border-gray-800';
        
        const preview = this.getTextPreview(note.content);
        const wordCount = note.wordCount || 0;
        
        const colorClasses = {
            red: 'border-l-4 border-l-red-500',
            blue: 'border-l-4 border-l-blue-500',
            green: 'border-l-4 border-l-green-500',
            yellow: 'border-l-4 border-l-yellow-500',
            purple: 'border-l-4 border-l-purple-500',
            orange: 'border-l-4 border-l-orange-500',
            pink: 'border-l-4 border-l-pink-500',
            cyan: 'border-l-4 border-l-cyan-500'
        };
        
        if (note.color && colorClasses[note.color]) {
            card.className += ' ' + colorClasses[note.color];
        }
        
        if (note.pinned) {
            card.className += ' border-t-2 border-t-primary';
        }
        
        card.innerHTML = `
            <div class="flex items-start justify-between mb-2">
                <h3 class="font-semibold text-on-surface-dark truncate flex-1">${note.title || 'Sin título'}</h3>
                <div class="flex items-center space-x-1 ml-2">
                    ${note.favorite ? '<span class="material-symbols-outlined text-yellow-500 text-lg">star</span>' : ''}
                    ${note.locked ? '<span class="material-symbols-outlined text-yellow-500 text-lg">lock</span>' : ''}
                </div>
            </div>
            <p class="text-sm text-on-surface-secondary-dark line-clamp-2 mb-3">${preview || 'Nota vacía'}</p>
            ${note.tags.length > 0 ? `
                <div class="flex flex-wrap gap-2 mb-3">
                    ${note.tags.slice(0, 3).map(tag => `
                        <span class="text-xs px-2 py-1 bg-primary/20 text-primary rounded-full">#${tag}</span>
                    `).join('')}
                    ${note.tags.length > 3 ? `<span class="text-xs px-2 py-1 bg-gray-700 text-on-surface-secondary-dark rounded-full">+${note.tags.length - 3}</span>` : ''}
                </div>
            ` : ''}
            <div class="text-xs text-on-surface-secondary-dark text-right">
                <span>${wordCount} palabra${wordCount !== 1 ? 's' : ''}</span> • <span>${this.formatDate(note.lastModified || note.timestamp)}</span>
            </div>
        `;
        
        card.addEventListener('click', () => this.openNote(note.id));
        
        let longPressTimer;
        card.addEventListener('touchstart', (e) => {
            longPressTimer = setTimeout(() => {
                this.showContextMenu(note, e.touches[0].clientX, e.touches[0].clientY);
            }, 500);
        });
        
        card.addEventListener('touchend', () => {
            clearTimeout(longPressTimer);
        });
        
        card.addEventListener('touchmove', () => {
            clearTimeout(longPressTimer);
        });
        
        return card;
    }

    getTextPreview(html) {
        const temp = document.createElement('div');
        temp.innerHTML = html;
        return temp.textContent.substring(0, 150) || '';
    }

    formatDate(timestamp) {
        const date = new Date(timestamp);
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) return 'Ahora';
        if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
        if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;
        if (diff < 604800000) return `${Math.floor(diff / 86400000)}d`;
        
        return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    }

    async openNote(id) {
        const note = await this.storage.getNote(id);
        
        if (note.locked && note.pin) {
            this.requestPIN(note.pin, () => {
                this.loadNoteInEditor(note);
            });
        } else {
            this.loadNoteInEditor(note);
        }
    }

    loadNoteInEditor(note) {
        this.currentNote = note;
        document.getElementById('noteTitle').value = note.title;
        document.getElementById('noteContent').innerHTML = note.content;
        
        const pinBtn = document.getElementById('pinBtn');
        if (note.pinned) {
            pinBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 1";
            pinBtn.classList.add('text-primary');
        } else {
            pinBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 0";
            pinBtn.classList.remove('text-primary');
        }
        
        const lockBtn = document.getElementById('lockBtn');
        if (note.locked) {
            lockBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 1";
            lockBtn.classList.add('text-yellow-500');
        } else {
            lockBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 0";
            lockBtn.classList.remove('text-yellow-500');
        }
        
        this.updateEditorStats();
        this.showScreen('editorScreen');
        this.startAutoSave();
    }

    showScreen(screenId) {
        document.getElementById('mainScreen').classList.toggle('hidden', screenId !== 'mainScreen');
        document.getElementById('editorScreen').classList.toggle('hidden', screenId !== 'editorScreen');
    }

    startAutoSave() {
        if (this.autoSaveTimer) clearInterval(this.autoSaveTimer);
        
        this.autoSaveTimer = setInterval(() => {
            if (this.currentNote) {
                this.saveCurrentNote();
            }
        }, 2000);
    }

    async saveCurrentNote() {
        if (!this.currentNote) return;
        
        this.currentNote.title = document.getElementById('noteTitle').value;
        this.currentNote.content = document.getElementById('noteContent').innerHTML;
        this.currentNote.tags = this.extractTags(this.currentNote.content);
        
        await this.saveNote(this.currentNote);
    }

    updateEditorStats() {
        const content = document.getElementById('noteContent');
        const text = content.innerText || '';
        const words = text.trim().split(/\s+/).filter(w => w.length > 0).length;
        const chars = text.length;
        
        document.getElementById('wordCount').textContent = `${words} palabra${words !== 1 ? 's' : ''}`;
        document.getElementById('charCount').textContent = `${chars} caracter${chars !== 1 ? 'es' : ''}`;
    }

    showContextMenu(note, x, y) {
        const menu = document.getElementById('contextMenu');
        menu.innerHTML = `
            <div class="bg-surface-dark/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-700 p-2 min-w-[240px]">
                <button onclick="noteManager.togglePin('${note.id}')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">push_pin</span>
                    <span class="text-on-surface-dark">${note.pinned ? 'Desanclar' : 'Anclar'}</span>
                </button>
                <button onclick="noteManager.toggleFavorite('${note.id}')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark" style="font-variation-settings: 'FILL' ${note.favorite ? 1 : 0}">star</span>
                    <span class="text-on-surface-dark">${note.favorite ? 'Quitar favorito' : 'Marcar favorito'}</span>
                </button>
                <button onclick="noteManager.changeColor('${note.id}')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">palette</span>
                    <span class="text-on-surface-dark">Cambiar color</span>
                </button>
                <button onclick="noteManager.shareNote('${note.id}')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">share</span>
                    <span class="text-on-surface-dark">Compartir</span>
                </button>
                <button onclick="noteManager.duplicateNote('${note.id}')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">content_copy</span>
                    <span class="text-on-surface-dark">Duplicar</span>
                </button>
                <button onclick="noteManager.deleteNoteConfirm('${note.id}')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-red-900/30 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-red-500">delete</span>
                    <span class="text-red-500">Eliminar</span>
                </button>
            </div>
        `;
        
        menu.style.left = `${Math.min(x, window.innerWidth - 260)}px`;
        menu.style.top = `${Math.min(y, window.innerHeight - 400)}px`;
        menu.classList.remove('hidden');
        
        setTimeout(() => {
            document.addEventListener('click', () => {
                menu.classList.add('hidden');
            }, { once: true });
        }, 100);
    }

    async togglePin(id) {
        const note = await this.storage.getNote(id);
        note.pinned = !note.pinned;
        await this.saveNote(note);
        
        if (this.currentNote && this.currentNote.id === id) {
            this.currentNote.pinned = note.pinned;
            const pinBtn = document.getElementById('pinBtn');
            if (note.pinned) {
                pinBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 1";
                pinBtn.classList.add('text-primary');
            } else {
                pinBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 0";
                pinBtn.classList.remove('text-primary');
            }
        }
        
        this.showToast(note.pinned ? 'Nota anclada' : 'Nota desanclada');
    }

    async toggleFavorite(id) {
        const note = await this.storage.getNote(id);
        note.favorite = !note.favorite;
        await this.saveNote(note);
        this.showToast(note.favorite ? 'Añadida a favoritas' : 'Quitada de favoritas');
    }

    async changeColor(id) {
        const note = await this.storage.getNote(id);
        this.showColorPicker(note);
    }

    showColorPicker(note) {
        const colors = [
            { name: 'Sin color', value: null, class: 'bg-gray-700' },
            { name: 'Rojo', value: 'red', class: 'bg-gradient-to-br from-red-500 to-red-600' },
            { name: 'Azul', value: 'blue', class: 'bg-gradient-to-br from-blue-500 to-blue-600' },
            { name: 'Verde', value: 'green', class: 'bg-gradient-to-br from-green-500 to-green-600' },
            { name: 'Amarillo', value: 'yellow', class: 'bg-gradient-to-br from-yellow-500 to-yellow-600' },
            { name: 'Morado', value: 'purple', class: 'bg-gradient-to-br from-purple-500 to-purple-600' },
            { name: 'Naranja', value: 'orange', class: 'bg-gradient-to-br from-orange-500 to-orange-600' },
            { name: 'Rosa', value: 'pink', class: 'bg-gradient-to-br from-pink-500 to-pink-600' },
            { name: 'Cyan', value: 'cyan', class: 'bg-gradient-to-br from-cyan-500 to-cyan-600' }
        ];
        
        const modal = this.createModal('Seleccionar Color', `
            <div class="grid grid-cols-3 gap-3">
                ${colors.map(color => `
                    <button data-color="${color.value}" class="color-option aspect-square ${color.class} rounded-2xl border-2 ${note.color === color.value ? 'border-white ring-2 ring-primary' : 'border-gray-700'} hover:scale-105 transition-all active:scale-95 flex items-center justify-center">
                        ${note.color === color.value ? '<span class="material-symbols-outlined text-white text-3xl">check</span>' : ''}
                    </button>
                `).join('')}
            </div>
        `);
        
        modal.querySelectorAll('.color-option').forEach(btn => {
            btn.addEventListener('click', async () => {
                const selectedColor = btn.getAttribute('data-color');
                note.color = selectedColor === 'null' ? null : selectedColor;
                await this.saveNote(note);
                this.closeModal();
                this.showToast('Color cambiado');
            });
        });
    }

    async shareNote(id) {
        const note = await this.storage.getNote(id);
        const text = `${note.title}\n\n${this.getTextPreview(note.content)}`;
        
        if (navigator.share) {
            try {
                await navigator.share({
                    title: note.title || 'Nota',
                    text: text
                });
            } catch (err) {
                this.copyToClipboard(text);
            }
        } else {
            this.copyToClipboard(text);
        }
    }

    copyToClipboard(text) {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(() => {
                this.showToast('Copiado al portapapeles');
            });
        } else {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            this.showToast('Copiado al portapapeles');
        }
    }

    async duplicateNote(id) {
        const note = await this.storage.getNote(id);
        const newNote = { ...note, id: Date.now().toString(), title: note.title + ' (copia)' };
        await this.saveNote(newNote);
        this.showToast('Nota duplicada');
    }

    deleteNoteConfirm(id) {
        const modal = this.createModal('¿Eliminar nota?', `
            <p class="text-on-surface-secondary-dark text-center mb-6">Esta acción no se puede deshacer. La nota se eliminará permanentemente.</p>
            <div class="flex space-x-3">
                <button onclick="noteManager.closeModal()" class="flex-1 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                    Cancelar
                </button>
                <button onclick="noteManager.confirmDelete('${id}')" class="flex-1 px-4 py-3 bg-gradient-to-r from-red-500 to-red-600 text-white rounded-xl hover:from-red-600 hover:to-red-700 transition-all active:scale-95">
                    Eliminar
                </button>
            </div>
        `);
    }

    async confirmDelete(id) {
        await this.deleteNote(id);
        if (this.currentNote && this.currentNote.id === id) {
            this.showScreen('mainScreen');
        }
        this.closeModal();
        this.showToast('Nota eliminada');
    }

    requestPIN(correctPIN, callback) {
        const modal = this.createModal('Ingresa el PIN', `
            <input type="password" id="pinInput" maxlength="4" inputmode="numeric" placeholder="••••" 
                   class="w-full bg-surface-dark text-on-surface-dark text-center text-2xl tracking-widest rounded-xl px-4 py-4 border-2 border-gray-700 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all mb-6">
            <div class="flex space-x-3">
                <button onclick="noteManager.closeModal()" class="flex-1 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                    Cancelar
                </button>
                <button id="confirmPinBtn" class="flex-1 px-4 py-3 bg-primary text-white rounded-xl hover:bg-violet-800 transition-all active:scale-95">
                    Confirmar
                </button>
            </div>
        `);
        
        const input = modal.querySelector('#pinInput');
        input.focus();
        
        const confirm = () => {
            if (input.value === correctPIN) {
                this.closeModal();
                callback();
            } else {
                input.value = '';
                input.classList.add('border-red-500');
                setTimeout(() => {
                    input.classList.remove('border-red-500');
                }, 500);
            }
        };
        
        modal.querySelector('#confirmPinBtn').addEventListener('click', confirm);
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') confirm();
        });
    }

    createModal(title, content) {
        const container = document.getElementById('modalContainer');
        container.innerHTML = `
            <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
                <div class="bg-surface-dark rounded-3xl p-6 w-full max-w-sm border border-gray-800 shadow-2xl animate-scale-in">
                    <h2 class="text-xl font-bold text-on-surface-dark mb-4 text-center">${title}</h2>
                    ${content}
                </div>
            </div>
        `;
        return container.firstElementChild;
    }

    closeModal() {
        document.getElementById('modalContainer').innerHTML = '';
    }

    showToast(message) {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = 'bg-white/95 text-black px-6 py-3 rounded-full shadow-lg font-medium animate-slide-up pointer-events-auto';
        toast.textContent = message;
        container.appendChild(toast);
        
        setTimeout(() => {
            toast.classList.add('opacity-0', 'transition-opacity');
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    }

    showMainMenu(x, y) {
        const menu = document.getElementById('contextMenu');
        const totalNotes = this.notes.length;
        const pinnedCount = this.notes.filter(n => n.pinned).length;
        const favoritesCount = this.notes.filter(n => n.favorite).length;
        const lockedCount = this.notes.filter(n => n.locked).length;
        
        menu.innerHTML = `
            <div class="bg-surface-dark/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-700 p-2 min-w-[260px]">
                <div class="px-4 py-3 border-b border-gray-700">
                    <p class="text-xs text-on-surface-secondary-dark">Estadísticas</p>
                    <p class="text-sm text-on-surface-dark mt-1">${totalNotes} nota${totalNotes !== 1 ? 's' : ''} • ${pinnedCount} anclada${pinnedCount !== 1 ? 's' : ''}</p>
                </div>
                
                <button onclick="noteManager.sortNotes('date')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">sort</span>
                    <span class="text-on-surface-dark">Ordenar por fecha</span>
                </button>
                
                <button onclick="noteManager.sortNotes('title')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">sort_by_alpha</span>
                    <span class="text-on-surface-dark">Ordenar por título</span>
                </button>
                
                <button onclick="noteManager.sortNotes('words')" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">format_size</span>
                    <span class="text-on-surface-dark">Ordenar por tamaño</span>
                </button>
                
                <div class="border-t border-gray-700 my-2"></div>
                
                <button onclick="noteManager.exportAllNotes()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">download</span>
                    <span class="text-on-surface-dark">Exportar todas las notas</span>
                </button>
                
                <button onclick="noteManager.importNotes()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">upload</span>
                    <span class="text-on-surface-dark">Importar notas</span>
                </button>
                
                <button onclick="noteManager.showStatistics()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">analytics</span>
                    <span class="text-on-surface-dark">Ver estadísticas</span>
                </button>
                
                <div class="border-t border-gray-700 my-2"></div>
                
                <button onclick="noteManager.deleteAllNotes()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-red-900/30 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-red-500">delete_sweep</span>
                    <span class="text-red-500">Eliminar todas las notas</span>
                </button>
                
                <div class="border-t border-gray-700 my-2"></div>
                
                <button onclick="noteManager.showAbout()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">info</span>
                    <span class="text-on-surface-dark">Acerca de</span>
                </button>
            </div>
        `;
        
        menu.style.left = `${Math.min(x - 240, window.innerWidth - 280)}px`;
        menu.style.top = `${Math.min(y + 10, window.innerHeight - 600)}px`;
        menu.classList.remove('hidden');
        
        setTimeout(() => {
            document.addEventListener('click', () => {
                menu.classList.add('hidden');
            }, { once: true });
        }, 100);
    }

    sortNotes(type) {
        switch(type) {
            case 'date':
                this.notes.sort((a, b) => {
                    if (a.pinned !== b.pinned) return b.pinned - a.pinned;
                    return b.lastModified - a.lastModified;
                });
                this.showToast('Ordenado por fecha');
                break;
            case 'title':
                this.notes.sort((a, b) => {
                    if (a.pinned !== b.pinned) return b.pinned - a.pinned;
                    return (a.title || 'Sin título').localeCompare(b.title || 'Sin título');
                });
                this.showToast('Ordenado por título');
                break;
            case 'words':
                this.notes.sort((a, b) => {
                    if (a.pinned !== b.pinned) return b.pinned - a.pinned;
                    return (b.wordCount || 0) - (a.wordCount || 0);
                });
                this.showToast('Ordenado por tamaño');
                break;
        }
        this.renderNotes();
    }

    async exportAllNotes() {
        if (this.notes.length === 0) {
            this.showToast('No hay notas para exportar');
            return;
        }

        const modal = this.createModal('Exportar Todas las Notas', `
            <p class="text-on-surface-secondary-dark text-center mb-6">Selecciona el formato de exportación</p>
            <div class="space-y-2">
                <button onclick="noteManager.doExportAll('json')" class="w-full flex items-center space-x-3 px-4 py-3 bg-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">code</span>
                    <div class="flex-1 text-left">
                        <p class="text-on-surface-dark font-medium">JSON</p>
                        <p class="text-xs text-on-surface-secondary-dark">Formato completo con metadatos</p>
                    </div>
                </button>
                <button onclick="noteManager.doExportAll('txt')" class="w-full flex items-center space-x-3 px-4 py-3 bg-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">description</span>
                    <div class="flex-1 text-left">
                        <p class="text-on-surface-dark font-medium">Texto plano</p>
                        <p class="text-xs text-on-surface-secondary-dark">Solo título y contenido</p>
                    </div>
                </button>
                <button onclick="noteManager.doExportAll('md')" class="w-full flex items-center space-x-3 px-4 py-3 bg-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                    <span class="material-symbols-outlined text-on-surface-dark">article</span>
                    <div class="flex-1 text-left">
                        <p class="text-on-surface-dark font-medium">Markdown</p>
                        <p class="text-xs text-on-surface-secondary-dark">Formato compatible con editores</p>
                    </div>
                </button>
            </div>
            <button onclick="noteManager.closeModal()" class="w-full mt-4 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                Cancelar
            </button>
        `);
    }

    doExportAll(format) {
        const date = new Date().toISOString().split('T')[0];
        
        if (format === 'json') {
            const data = JSON.stringify(this.notes, null, 2);
            this.downloadFile(`notas-backup-${date}.json`, data, 'application/json');
        } else if (format === 'txt') {
            const text = this.notes.map(note => {
                return `${note.title || 'Sin título'}\n${'='.repeat(50)}\n${this.getTextPreview(note.content)}\n\n`;
            }).join('\n');
            this.downloadFile(`notas-${date}.txt`, text, 'text/plain');
        } else if (format === 'md') {
            const markdown = this.notes.map(note => {
                return `# ${note.title || 'Sin título'}\n\n${this.getTextPreview(note.content)}\n\n---\n\n`;
            }).join('');
            this.downloadFile(`notas-${date}.md`, markdown, 'text/markdown');
        }
        
        this.closeModal();
        this.showToast(`${this.notes.length} notas exportadas`);
    }

    downloadFile(filename, content, type = 'text/plain') {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    importNotes() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        
        input.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            try {
                const text = await file.text();
                const importedNotes = JSON.parse(text);
                
                if (!Array.isArray(importedNotes)) {
                    this.showToast('Archivo inválido');
                    return;
                }
                
                const modal = this.createModal('Importar Notas', `
                    <p class="text-on-surface-secondary-dark text-center mb-6">Se encontraron ${importedNotes.length} notas. ¿Cómo deseas importarlas?</p>
                    <div class="space-y-2">
                        <button onclick="noteManager.doImport(${JSON.stringify(importedNotes).replace(/"/g, '&quot;')}, 'merge')" class="w-full px-4 py-3 bg-primary text-white rounded-xl hover:bg-violet-800 transition-all active:scale-95">
                            Combinar con existentes
                        </button>
                        <button onclick="noteManager.doImport(${JSON.stringify(importedNotes).replace(/"/g, '&quot;')}, 'replace')" class="w-full px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                            Reemplazar todas
                        </button>
                        <button onclick="noteManager.closeModal()" class="w-full px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                            Cancelar
                        </button>
                    </div>
                `);
            } catch (error) {
                this.showToast('Error al leer el archivo');
            }
        });
        
        input.click();
    }

    async doImport(importedNotes, mode) {
        if (mode === 'replace') {
            for (const note of this.notes) {
                await this.storage.deleteNote(note.id);
            }
        }
        
        for (const note of importedNotes) {
            note.id = Date.now().toString() + Math.random().toString(36).substr(2, 9);
            await this.storage.saveNote(note);
        }
        
        await this.loadNotes();
        this.renderNotes();
        this.closeModal();
        this.showToast(`${importedNotes.length} notas importadas`);
    }

    showStatistics() {
        const totalNotes = this.notes.length;
        const totalWords = this.notes.reduce((sum, note) => sum + (note.wordCount || 0), 0);
        const totalChars = this.notes.reduce((sum, note) => sum + (note.charCount || 0), 0);
        const pinnedCount = this.notes.filter(n => n.pinned).length;
        const favoritesCount = this.notes.filter(n => n.favorite).length;
        const lockedCount = this.notes.filter(n => n.locked).length;
        const avgWords = totalNotes > 0 ? Math.round(totalWords / totalNotes) : 0;
        
        const allTags = this.notes.flatMap(n => n.tags || []);
        const tagCounts = {};
        allTags.forEach(tag => {
            tagCounts[tag] = (tagCounts[tag] || 0) + 1;
        });
        const topTags = Object.entries(tagCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5);
        
        const modal = this.createModal('Estadísticas', `
            <div class="space-y-4">
                <div class="grid grid-cols-2 gap-3">
                    <div class="bg-gradient-to-br from-primary to-violet-700 rounded-xl p-4 text-center">
                        <p class="text-3xl font-bold text-white">${totalNotes}</p>
                        <p class="text-xs text-white/80 mt-1">Notas totales</p>
                    </div>
                    <div class="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-4 text-center">
                        <p class="text-3xl font-bold text-white">${totalWords.toLocaleString()}</p>
                        <p class="text-xs text-white/80 mt-1">Palabras totales</p>
                    </div>
                    <div class="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-4 text-center">
                        <p class="text-3xl font-bold text-white">${avgWords}</p>
                        <p class="text-xs text-white/80 mt-1">Promedio palabras</p>
                    </div>
                    <div class="bg-gradient-to-br from-yellow-500 to-yellow-600 rounded-xl p-4 text-center">
                        <p class="text-3xl font-bold text-white">${pinnedCount}</p>
                        <p class="text-xs text-white/80 mt-1">Ancladas</p>
                    </div>
                </div>
                
                <div class="bg-surface-dark rounded-xl p-4 border border-gray-700">
                    <p class="text-sm font-medium text-on-surface-dark mb-3">Detalles</p>
                    <div class="space-y-2 text-sm">
                        <div class="flex justify-between">
                            <span class="text-on-surface-secondary-dark">Favoritas</span>
                            <span class="text-on-surface-dark font-medium">${favoritesCount}</span>
                        </div>
                        <div class="flex justify-between">
                            <span class="text-on-surface-secondary-dark">Bloqueadas</span>
                            <span class="text-on-surface-dark font-medium">${lockedCount}</span>
                        </div>
                        <div class="flex justify-between">
                            <span class="text-on-surface-secondary-dark">Caracteres totales</span>
                            <span class="text-on-surface-dark font-medium">${totalChars.toLocaleString()}</span>
                        </div>
                    </div>
                </div>
                
                ${topTags.length > 0 ? `
                    <div class="bg-surface-dark rounded-xl p-4 border border-gray-700">
                        <p class="text-sm font-medium text-on-surface-dark mb-3">Etiquetas más usadas</p>
                        <div class="flex flex-wrap gap-2">
                            ${topTags.map(([tag, count]) => `
                                <span class="bg-primary/20 text-primary px-2 py-1 rounded-full text-xs">
                                    #${tag} <span class="opacity-60">(${count})</span>
                                </span>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
            <button onclick="noteManager.closeModal()" class="w-full mt-4 px-4 py-3 bg-primary text-white rounded-xl hover:bg-violet-800 transition-all active:scale-95">
                Cerrar
            </button>
        `);
    }

    deleteAllNotes() {
        if (this.notes.length === 0) {
            this.showToast('No hay notas para eliminar');
            return;
        }
        const modal = this.createModal('Eliminar Todas las Notas', `
            <p class="text-on-surface-secondary-dark text-center mb-2">Esta acción eliminará permanentemente <strong class="text-red-500">${this.notes.length} nota${this.notes.length !== 1 ? 's' : ''}</strong>.</p>
            <p class="text-on-surface-secondary-dark text-center mb-6 text-sm">No se puede deshacer.</p>
            <div class="flex space-x-3">
                <button onclick="noteManager.closeModal()" class="flex-1 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                    Cancelar
                </button>
                <button onclick="noteManager.confirmDeleteAll()" class="flex-1 px-4 py-3 bg-gradient-to-r from-red-500 to-red-600 text-white rounded-xl hover:from-red-600 hover:to-red-700 transition-all active:scale-95">
                    Eliminar Todo
                </button>
            </div>
        `);
    }

    async confirmDeleteAll() {
        const count = this.notes.length;
        for (const note of this.notes) {
            await this.storage.deleteNote(note.id);
        }
        await this.loadNotes();
        this.renderNotes();
        this.closeModal();
        this.showToast(`${count} nota${count !== 1 ? 's' : ''} eliminada${count !== 1 ? 's' : ''}`);
    }

    showAbout() {
        this.createModal('Notas Pro', `
            <div class="text-center space-y-4">
                <div class="w-20 h-20 bg-gradient-to-br from-primary to-violet-700 rounded-3xl mx-auto flex items-center justify-center">
                    <span class="material-symbols-outlined text-white text-5xl">edit_note</span>
                </div>
                <div>
                    <p class="text-xl font-semibold text-on-surface-dark">Notas Pro</p>
                    <p class="text-on-surface-secondary-dark text-sm">Versión 1.0.0</p>
                </div>
                <div class="bg-surface-dark rounded-xl p-4 border border-gray-700 text-left">
                    <p class="text-xs text-on-surface-secondary-dark mb-2">Funcionalidades</p>
                    <ul class="text-sm text-on-surface-dark space-y-1">
                        <li>✨ Diseño OLED optimizado</li>
                        <li>📱 PWA instalable</li>
                        <li>🔒 Bloqueo de notas con PIN</li>
                        <li>🎨 Colores personalizados</li>
                        <li>⭐ Sistema de favoritos</li>
                        <li>🔍 Búsqueda instantánea</li>
                        <li>💾 Almacenamiento offline</li>
                        <li>📤 Exportar/Importar en JSON</li>
                    </ul>
                </div>
                <p class="text-xs text-on-surface-secondary-dark">
                    Hecho con ❤️ usando Tailwind CSS y Material Design
                </p>
            </div>
            <button onclick="noteManager.closeModal()" class="w-full mt-4 px-4 py-3 bg-primary text-white rounded-xl hover:bg-violet-800 transition-all active:scale-95">
                Cerrar
            </button>
        `);
    }
}

// ==================== INIT ====================
const noteManager = new NoteManager();

document.addEventListener('DOMContentLoaded', async () => {
    await noteManager.init();
    noteManager.setFilter('all');

    // FAB
    document.getElementById('fabBtn').addEventListener('click', () => {
        const note = noteManager.createNote();
        noteManager.currentNote = note;
        noteManager.loadNoteInEditor(note);
    });

    // Back button
    document.getElementById('backBtn').addEventListener('click', async () => {
        await noteManager.saveCurrentNote();
        noteManager.showScreen('mainScreen');
        if (noteManager.autoSaveTimer) {
            clearInterval(noteManager.autoSaveTimer);
        }
    });

    // Search
    document.getElementById('searchBtn').addEventListener('click', () => {
        const searchBar = document.getElementById('searchBar');
        searchBar.classList.toggle('hidden');
        if (!searchBar.classList.contains('hidden')) {
            document.getElementById('searchInput').focus();
        }
    });
    
    // Main menu
    document.getElementById('menuBtn').addEventListener('click', (e) => {
        noteManager.showMainMenu(e.clientX, e.clientY);
    });
    
    document.getElementById('searchInput').addEventListener('input', (e) => {
        noteManager.searchNotes(e.target.value);
    });
    
    // Filters
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const filter = btn.getAttribute('data-filter');
            noteManager.setFilter(filter);
        });
    });
    
    // Editor stats
    const noteContent = document.getElementById('noteContent');
    const noteTitle = document.getElementById('noteTitle');
    
    noteContent.addEventListener('input', () => {
        noteManager.updateEditorStats();
    });
    
    noteTitle.addEventListener('input', () => {
        noteManager.updateEditorStats();
    });

    // Pin button
    document.getElementById('pinBtn').addEventListener('click', async () => {
        if (noteManager.currentNote) {
            await noteManager.togglePin(noteManager.currentNote.id);
        }
    });

    // Lock button
    document.getElementById('lockBtn').addEventListener('click', () => {
        if (!noteManager.currentNote) return;

        if (noteManager.currentNote.locked) {
            noteManager.currentNote.locked = false;
            noteManager.currentNote.pin = null;
            noteManager.saveCurrentNote();
            noteManager.showToast('Nota desbloqueada');
            const lockBtn = document.getElementById('lockBtn');
            lockBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 0";
            lockBtn.classList.remove('text-yellow-500');
        } else {
            const modal = noteManager.createModal('Establecer PIN', `
                <p class="text-on-surface-secondary-dark text-center mb-4">Crea un PIN de 4 dígitos para bloquear esta nota.</p>
                <input type="password" id="pinInput" maxlength="4" inputmode="numeric" placeholder="••••" 
                       class="w-full bg-surface-dark text-on-surface-dark text-center text-2xl tracking-widest rounded-xl px-4 py-4 border-2 border-gray-700 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all mb-6">
                <div class="flex space-x-3">
                    <button onclick="noteManager.closeModal()" class="flex-1 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                        Cancelar
                    </button>
                    <button id="confirmPinBtn" class="flex-1 px-4 py-3 bg-primary text-white rounded-xl hover:bg-violet-800 transition-all active:scale-95">
                        Confirmar
                    </button>
                </div>
            `);
            
            const input = modal.querySelector('#pinInput');
            input.focus();
            
            modal.querySelector('#confirmPinBtn').addEventListener('click', () => {
                if (input.value.length === 4 && /^\d{4}$/.test(input.value)) {
                    noteManager.currentNote.locked = true;
                    noteManager.currentNote.pin = input.value;
                    noteManager.saveCurrentNote();
                    noteManager.closeModal();
                    noteManager.showToast('Nota bloqueada');
                    const lockBtn = document.getElementById('lockBtn');
                    lockBtn.querySelector('.material-symbols-outlined').style.fontVariationSettings = "'FILL' 1";
                    lockBtn.classList.add('text-yellow-500');
                } else {
                    noteManager.showToast('El PIN debe tener 4 dígitos');
                }
            });
        }
    });

    // More options button
    document.getElementById('moreBtn').addEventListener('click', (e) => {
        noteManager.showEditorMenu(e.clientX, e.clientY);
    });

    // Text selection menu
    const handler = () => noteManager.handleTextSelection();
    noteContent.addEventListener('mouseup', handler);
    noteContent.addEventListener('keyup', handler);
    noteContent.addEventListener('touchend', handler);

    // Toolbar
    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const action = btn.getAttribute('data-action');
            noteManager.executeEditorAction(action);
        });
    });
});


function executeEditorAction(action) {
    switch(action) {
        case 'h1':
            document.execCommand('formatBlock', false, '<h1>');
            break;
        case 'h2':
            document.execCommand('formatBlock', false, '<h2>');
            break;
        case 'h3':
            document.execCommand('formatBlock', false, '<h3>');
            break;
        case 'bold':
            document.execCommand('bold');
            break;
        case 'italic':
            document.execCommand('italic');
            break;
        case 'underline':
            document.execCommand('underline');
            break;
        case 'list':
            document.execCommand('insertUnorderedList');
            break;
        case 'checklist':
            const item = document.createElement('div');
            item.innerHTML = '<input type="checkbox"> <span contenteditable="true">Nueva tarea</span>';
            const selection = window.getSelection();
            if (selection.rangeCount > 0) {
                const range = selection.getRangeAt(0);
                range.insertNode(item);
            }
            break;
    }
}

// ==================== MAIN MENU ====================
function showMainMenu(x, y) {
    const menu = document.getElementById('contextMenu');
    menu.innerHTML = `
        <div class="bg-surface-dark/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-800 p-2 min-w-[240px]">
            <button onclick="exportAllNotes()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">download</span>
                <span class="text-on-surface-dark">Exportar todas las notas</span>
            </button>
            <button onclick="importNotes()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">upload</span>
                <span class="text-on-surface-dark">Importar notas</span>
            </button>
            <button onclick="showStats()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">analytics</span>
                <span class="text-on-surface-dark">Estadísticas</span>
            </button>
            <button onclick="deleteAllNotes()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-red-900/30 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-red-500">delete_sweep</span>
                <span class="text-red-500">Eliminar todas las notas</span>
            </button>
            <div class="border-t border-gray-700 my-2"></div>
            <button onclick="showAbout()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">info</span>
                <span class="text-on-surface-dark">Acerca de</span>
            </button>
        </div>
    `;
    
    menu.style.left = `${Math.min(x, window.innerWidth - 260)}px`;
    menu.style.top = `${Math.min(y, window.innerHeight - 400)}px`;
    menu.classList.remove('hidden');
    
    setTimeout(() => {
        document.addEventListener('click', () => {
            menu.classList.add('hidden');
        }, { once: true });
    }, 100);
}

async function exportAllNotes() {
    const notes = await noteManager.storage.getAllNotes();
    const data = JSON.stringify(notes, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notas-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    noteManager.showToast('Notas exportadas');
}

function importNotes() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = async (event) => {
                try {
                    const notes = JSON.parse(event.target.result);
                    for (const note of notes) {
                        await noteManager.storage.saveNote(note);
                    }
                    await noteManager.loadNotes();
                    noteManager.renderNotes();
                    noteManager.showToast(`${notes.length} notas importadas`);
                } catch (err) {
                    noteManager.showToast('Error al importar notas');
                }
            };
            reader.readAsText(file);
        }
    };
    input.click();
}

async function showStats() {
    const notes = await noteManager.storage.getAllNotes();
    const totalWords = notes.reduce((sum, note) => sum + (note.wordCount || 0), 0);
    const totalChars = notes.reduce((sum, note) => sum + (note.charCount || 0), 0);
    const pinnedCount = notes.filter(n => n.pinned).length;
    const favoritesCount = notes.filter(n => n.favorite).length;
    const lockedCount = notes.filter(n => n.locked).length;
    
    noteManager.createModal('Estadísticas', `
        <div class="space-y-4 text-on-surface-dark">
            <div class="flex justify-between items-center p-3 bg-surface-light/5 rounded-xl">
                <span class="text-on-surface-secondary-dark">Total de notas</span>
                <span class="text-2xl font-bold text-primary">${notes.length}</span>
            </div>
            <div class="flex justify-between items-center p-3 bg-surface-light/5 rounded-xl">
                <span class="text-on-surface-secondary-dark">Palabras totales</span>
                <span class="text-xl font-semibold">${totalWords.toLocaleString()}</span>
            </div>
            <div class="flex justify-between items-center p-3 bg-surface-light/5 rounded-xl">
                <span class="text-on-surface-secondary-dark">Caracteres totales</span>
                <span class="text-xl font-semibold">${totalChars.toLocaleString()}</span>
            </div>
            <div class="grid grid-cols-3 gap-3 mt-4">
                <div class="text-center p-3 bg-surface-light/5 rounded-xl">
                    <div class="text-2xl font-bold text-primary">${pinnedCount}</div>
                    <div class="text-xs text-on-surface-secondary-dark mt-1">Ancladas</div>
                </div>
                <div class="text-center p-3 bg-surface-light/5 rounded-xl">
                    <div class="text-2xl font-bold text-yellow-500">${favoritesCount}</div>
                    <div class="text-xs text-on-surface-secondary-dark mt-1">Favoritas</div>
                </div>
                <div class="text-center p-3 bg-surface-light/5 rounded-xl">
                    <div class="text-2xl font-bold text-red-500">${lockedCount}</div>
                    <div class="text-xs text-on-surface-secondary-dark mt-1">Bloqueadas</div>
                </div>
            </div>
        </div>
        <button onclick="noteManager.closeModal()" class="w-full mt-6 px-4 py-3 bg-primary text-white rounded-xl hover:bg-violet-800 transition-all active:scale-95">
            Cerrar
        </button>
    `);
}

function deleteAllNotes() {
    noteManager.createModal('¿Eliminar todas las notas?', `
        <p class="text-on-surface-secondary-dark text-center mb-6">Esta acción eliminará permanentemente todas tus notas. No se puede deshacer.</p>
        <div class="flex space-x-3">
            <button onclick="noteManager.closeModal()" class="flex-1 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
                Cancelar
            </button>
            <button onclick="confirmDeleteAll()" class="flex-1 px-4 py-3 bg-gradient-to-r from-red-500 to-red-600 text-white rounded-xl hover:from-red-600 hover:to-red-700 transition-all active:scale-95">
                Eliminar Todo
            </button>
        </div>
    `);
}

async function confirmDeleteAll() {
    const notes = await noteManager.storage.getAllNotes();
    for (const note of notes) {
        await noteManager.storage.deleteNote(note.id);
    }
    await noteManager.loadNotes();
    noteManager.renderNotes();
    noteManager.closeModal();
    noteManager.showToast('Todas las notas eliminadas');
}

function showAbout() {
    noteManager.createModal('Notas Pro', `
        <div class="text-center space-y-4">
            <div class="w-20 h-20 mx-auto bg-gradient-to-br from-primary to-violet-600 rounded-3xl flex items-center justify-center">
                <span class="material-symbols-outlined text-white text-5xl">note</span>
            </div>
            <div class="text-on-surface-dark">
                <p class="font-semibold text-lg mb-2">Versión 1.0.0</p>
                <p class="text-sm text-on-surface-secondary-dark mb-4">Aplicación de notas avanzada con diseño OLED</p>
                <div class="space-y-2 text-xs text-on-surface-secondary-dark">
                    <p>✨ Diseño optimizado para móviles</p>
                    <p>🎨 Tailwind CSS + Material Icons</p>
                    <p>💾 Almacenamiento local con IndexedDB</p>
                    <p>🌐 Funciona 100% offline</p>
                </div>
            </div>
        </div>
        <button onclick="noteManager.closeModal()" class="w-full mt-6 px-4 py-3 bg-primary text-white rounded-xl hover:bg-violet-800 transition-all active:scale-95">
            Cerrar
        </button>
    `);
}

// ==================== EDITOR MENU ====================
function showEditorMenu(x, y) {
    const menu = document.getElementById('contextMenu');
    menu.innerHTML = `
        <div class="bg-surface-dark/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-800 p-2 min-w-[240px]">
            <button onclick="changeNoteColor()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">palette</span>
                <span class="text-on-surface-dark">Cambiar color</span>
            </button>
            <button onclick="showTextColorPicker()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">format_color_text</span>
                <span class="text-on-surface-dark">Color de fuente</span>
            </button>
            <button onclick="insertDrawing()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">draw</span>
                <span class="text-on-surface-dark">Dibujar</span>
            </button>
            <button onclick="exportCurrentNote()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">download</span>
                <span class="text-on-surface-dark">Exportar nota</span>
            </button>
            <div class="border-t border-gray-700 my-2"></div>
            <button onclick="deleteCurrentNote()" class="w-full flex items-center space-x-3 px-4 py-3 rounded-xl hover:bg-red-900/30 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-red-500">delete</span>
                <span class="text-red-500">Eliminar nota</span>
            </button>
        </div>
    `;
    
    menu.style.left = `${Math.min(x, window.innerWidth - 260)}px`;
    menu.style.top = `${Math.min(y, window.innerHeight - 400)}px`;
    menu.classList.remove('hidden');
    
    setTimeout(() => {
        document.addEventListener('click', () => {
            menu.classList.add('hidden');
        }, { once: true });
    }, 100);
}

function changeNoteColor() {
    if (noteManager.currentNote) {
        noteManager.showColorPicker(noteManager.currentNote);
    }
}

function showTextColorPicker() {
    const colors = [
        { name: 'Blanco', value: '#ffffff' },
        { name: 'Rojo', value: '#ef4444' },
        { name: 'Azul', value: '#3b82f6' },
        { name: 'Verde', value: '#10b981' },
        { name: 'Amarillo', value: '#f59e0b' },
        { name: 'Morado', value: '#8b5cf6' },
        { name: 'Rosa', value: '#ec4899' },
        { name: 'Cyan', value: '#06b6d4' },
        { name: 'Naranja', value: '#f97316' },
        { name: 'Lima', value: '#84cc16' },
        { name: 'Índigo', value: '#6366f1' },
        { name: 'Gris', value: '#9ca3af' }
    ];
    
    const modal = noteManager.createModal('Color de Fuente', `
        <div class="grid grid-cols-4 gap-3">
            ${colors.map(color => `
                <button data-color="${color.value}" class="text-color-option aspect-square rounded-2xl border-2 border-gray-700 hover:scale-105 transition-all active:scale-95 flex items-center justify-center text-2xl font-bold" style="background: ${color.value}; color: ${color.value === '#ffffff' ? '#000' : '#fff'}">
                    A
                </button>
            `).join('')}
        </div>
        <button onclick="noteManager.closeModal()" class="w-full mt-6 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
            Cerrar
        </button>
    `);
    
    modal.querySelectorAll('.text-color-option').forEach(btn => {
        btn.addEventListener('click', () => {
            const color = btn.getAttribute('data-color');
            document.execCommand('foreColor', false, color);
            noteManager.closeModal();
            noteManager.showToast('Color aplicado');
        });
    });
}

function insertDrawing() {
    noteManager.showToast('Función de dibujo próximamente');
}

function exportCurrentNote() {
    if (!noteManager.currentNote) return;
    
    const modal = noteManager.createModal('Exportar Nota', `
        <div class="space-y-3">
            <button onclick="exportAs('txt')" class="w-full flex items-center space-x-3 px-4 py-3 bg-surface-light/5 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">description</span>
                <span class="text-on-surface-dark">Texto plano (.txt)</span>
            </button>
            <button onclick="exportAs('md')" class="w-full flex items-center space-x-3 px-4 py-3 bg-surface-light/5 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">markdown</span>
                <span class="text-on-surface-dark">Markdown (.md)</span>
            </button>
            <button onclick="exportAs('html')" class="w-full flex items-center space-x-3 px-4 py-3 bg-surface-light/5 rounded-xl hover:bg-gray-700 transition-all text-left active:scale-95">
                <span class="material-symbols-outlined text-on-surface-dark">code</span>
                <span class="text-on-surface-dark">HTML (.html)</span>
            </button>
        </div>
        <button onclick="noteManager.closeModal()" class="w-full mt-6 px-4 py-3 bg-surface-dark text-on-surface-dark rounded-xl border border-gray-700 hover:bg-gray-700 transition-all active:scale-95">
            Cancelar
        </button>
    `);
}

function exportAs(format) {
    const note = noteManager.currentNote;
    const title = note.title || 'nota';
    const content = document.getElementById('noteContent').innerText;
    const htmlContent = document.getElementById('noteContent').innerHTML;
    
    let fileContent, fileName;
    
    if (format === 'txt') {
        fileContent = `${title}\n\n${content}`;
        fileName = `${title}.txt`;
    } else if (format === 'md') {
        fileContent = `# ${title}\n\n${content}`;
        fileName = `${title}.md`;
    } else if (format === 'html') {
        fileContent = `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; 
               max-width: 800px; margin: 40px auto; padding: 20px; line-height: 1.6; }
        h1 { font-size: 32px; margin-bottom: 20px; }
    </style>
</head>
<body>
    <h1>${title}</h1>
    ${htmlContent}
</body>
</html>`;
        fileName = `${title}.html`;
    }
    
    const blob = new Blob([fileContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    
    noteManager.closeModal();
    noteManager.showToast('Nota exportada');
}

function deleteCurrentNote() {
    if (noteManager.currentNote) {
        noteManager.deleteNoteConfirm(noteManager.currentNote.id);
    }
}

// ==================== TEXT SELECTION MENU ====================
function handleTextSelection() {
    setTimeout(() => {
        const selection = window.getSelection();
        const selectedText = selection.toString().trim();
        
        if (selectedText.length > 0) {
            const range = selection.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            showSelectionMenu(rect);
        } else {
            hideSelectionMenu();
        }
    }, 10);
}

function showSelectionMenu(rect) {
    const menu = document.getElementById('selectionMenu');
    menu.innerHTML = `
        <button onclick="applyFormat('bold')" class="p-2 hover:bg-gray-700 rounded-lg transition-all active:scale-95" title="Negrita">
            <span class="material-symbols-outlined text-on-surface-dark">format_bold</span>
        </button>
        <button onclick="applyFormat('italic')" class="p-2 hover:bg-gray-700 rounded-lg transition-all active:scale-95" title="Cursiva">
            <span class="material-symbols-outlined text-on-surface-dark">format_italic</span>
        </button>
        <button onclick="applyFormat('underline')" class="p-2 hover:bg-gray-700 rounded-lg transition-all active:scale-95" title="Subrayado">
            <span class="material-symbols-outlined text-on-surface-dark">format_underlined</span>
        </button>
        <button onclick="applyFormat('highlight')" class="p-2 hover:bg-gray-700 rounded-lg transition-all active:scale-95" title="Resaltar">
            <span class="material-symbols-outlined text-on-surface-dark">highlight</span>
        </button>
        <button onclick="applyFormat('strikethrough')" class="p-2 hover:bg-gray-700 rounded-lg transition-all active:scale-95" title="Tachado">
            <span class="material-symbols-outlined text-on-surface-dark">strikethrough_s</span>
        </button>
        <button onclick="showQuickColorPicker()" class="p-2 hover:bg-gray-700 rounded-lg transition-all active:scale-95" title="Color">
            <span class="material-symbols-outlined text-on-surface-dark">format_color_text</span>
        </button>
    `;
    
    const menuWidth = 300;
    const menuHeight = 60;
    let left = rect.left + (rect.width / 2) - (menuWidth / 2);
    let top = rect.top - menuHeight - 10;
    
    // Adjust if menu goes off screen
    if (left < 10) left = 10;
    if (left + menuWidth > window.innerWidth - 10) left = window.innerWidth - menuWidth - 10;
    if (top < 10) top = rect.bottom + 10;
    
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.classList.remove('hidden');
}

function hideSelectionMenu() {
    document.getElementById('selectionMenu').classList.add('hidden');
}

function applyFormat(format) {
    switch(format) {
        case 'bold':
            document.execCommand('bold');
            break;
        case 'italic':
            document.execCommand('italic');
            break;
        case 'underline':
            document.execCommand('underline');
            break;
        case 'highlight':
            document.execCommand('hiliteColor', false, '#fbbf24');
            break;
        case 'strikethrough':
            document.execCommand('strikeThrough');
            break;
    }
    hideSelectionMenu();
}

function showQuickColorPicker() {
    const colors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
    const menu = document.getElementById('selectionMenu');
    
    menu.innerHTML = `
        <button onclick="hideSelectionMenu()" class="p-2 hover:bg-gray-700 rounded-lg transition-all active:scale-95">
            <span class="material-symbols-outlined text-on-surface-dark">arrow_back</span>
        </button>
        ${colors.map(color => `
            <button onclick="applyTextColor('${color}')" class="w-8 h-8 rounded-lg border-2 border-gray-700 hover:scale-110 transition-all active:scale-95" style="background: ${color}"></button>
        `).join('')}
    `;
}

function applyTextColor(color) {
    document.execCommand('foreColor', false, color);
    hideSelectionMenu();
}

// Service Worker
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Offline detection
window.addEventListener('online', () => {
    document.getElementById('offlineIndicator').classList.remove('translate-y-0');
    document.getElementById('offlineIndicator').classList.add('-translate-y-full');
});

window.addEventListener('offline', () => {
    document.getElementById('offlineIndicator').classList.remove('-translate-y-full');
    document.getElementById('offlineIndicator').classList.add('translate-y-0');
});

if (!navigator.onLine) {
    document.getElementById('offlineIndicator').classList.remove('-translate-y-full');
    document.getElementById('offlineIndicator').classList.add('translate-y-0');
}
