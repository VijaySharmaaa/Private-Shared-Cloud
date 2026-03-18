import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const useProjectStore = create(
  persist(
    (set, get) => ({
      selectedProjectId: null,
      projects: [],
      
      setSelectedProject: (projectId) => {
        set({ selectedProjectId: projectId });
      },
      
      setProjects: (projects) => {
        set({ projects });
        // Don't auto-select a project - let user choose or use "All Projects"
        // This allows admins to see all projects' content by default
      },
      
      clearSelectedProject: () => {
        set({ selectedProjectId: null });
      },
    }),
    {
      name: 'project-storage',
      partialize: (state) => ({ selectedProjectId: state.selectedProjectId }),
    }
  )
);

export default useProjectStore;

