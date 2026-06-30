import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "../api";
import useProjectStore from "../store/projectStore";
import useThemeStore from "../store/themeStore";
import { useAuthStore } from "../store/authStore";
import { HiChevronDown } from "react-icons/hi";

export default function ProjectSelector() {
  const isDarkMode = useThemeStore((s) => s.isDarkMode);
  const { user } = useAuthStore();
  const { selectedProjectId, setSelectedProject, setProjects, projects } = useProjectStore();

  // All hooks must be called before any conditional returns
  const { data: projectsData, isLoading, error } = useQuery({
    queryKey: ["projects", "my-projects"],
    queryFn: async () => (await api.get("/projects/my_projects/")).data,
    staleTime: 5 * 60 * 1000,
    retry: 1,
    enabled: !!user, // Fetch for all logged-in users
  });

  useEffect(() => {
    if (projectsData) setProjects(projectsData);
  }, [projectsData, setProjects]);

  const selectedProject = projects.find((p) => p.id === selectedProjectId);
  const displayText = selectedProject ? selectedProject.name : "All Memories";

  // ---- width measurement ----
  const measureRef = useRef(null);
  const [selectWidth, setSelectWidth] = useState(undefined);

  useLayoutEffect(() => {
    if (!measureRef.current) return;
    const textWidth = measureRef.current.getBoundingClientRect().width;

    // Add padding + icon space (adjust if you change pr-5 or icon size)
    const extra = 24; // ~ icon + tiny gap
    const max = 260;  // optional cap for header
    setSelectWidth(Math.min(textWidth + extra, max));
  }, [displayText, isDarkMode]); // re-measure when selection/theme changes

  if (!user) return null;
  if (!isLoading && projects.length === 0) return null;
  if (error) return null;

  if (isLoading) {
    return (
      <div className={`text-xs ${isDarkMode ? "text-gray-400" : "text-gray-500"}`}>
        Loading...
      </div>
    );
  }

  // 1 project: show name as static label (no dropdown)
  if (projects.length === 1) {
    return (
      <span className={`text-lg font-semibold ${isDarkMode ? "text-white" : "text-gray-900"}`}>
        {projects[0].name}
      </span>
    );
  }

  // 2+ projects: show dropdown
  return (
    <div className="inline-flex items-center">
      <span
        ref={measureRef}
        className="absolute -z-10 opacity-0 pointer-events-none whitespace-nowrap text-lg font-semibold"
        style={{ fontFamily: "inherit" }}
      >
        {displayText}
      </span>

      <div className="relative inline-flex items-center" style={{ width: selectWidth }}>
        <select
          value={selectedProjectId ?? ""}
          onChange={(e) => setSelectedProject(e.target.value ? parseInt(e.target.value) : null)}
          className={`
            appearance-none bg-transparent
            text-lg font-semibold cursor-pointer transition-colors
            w-full
            pr-5 pl-0 py-0 m-0 border-0 outline-none
            ${isDarkMode ? "text-white hover:text-gray-200" : "text-gray-900 hover:text-gray-700"}
          `}
        >
          <option value="" className={isDarkMode ? "bg-gray-800 text-white" : "bg-white text-gray-900"}>
            All Memories
          </option>
          {projects.map((p) => (
            <option
              key={p.id}
              value={p.id}
              className={isDarkMode ? "bg-gray-800 text-white" : "bg-white text-gray-900"}
              style={{ fontSize: "14px" }}
            >
              {p.name}
            </option>
          ))}
        </select>

        <HiChevronDown
          className={`pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 ${
            isDarkMode ? "text-gray-400" : "text-gray-500"
          }`}
          size={16}
        />
      </div>
    </div>
  );
}
