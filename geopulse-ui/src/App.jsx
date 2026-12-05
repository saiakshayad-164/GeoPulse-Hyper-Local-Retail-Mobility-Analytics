import React, { useState, useEffect } from 'react';
import { Provider } from 'react-redux';
import { createStore, combineReducers, applyMiddleware } from 'redux';
import keplerGlReducer from '@kepler.gl/reducers';
import KeplerGl from '@kepler.gl/components';

const reducers = combineReducers({
  keplerGl: keplerGlReducer,
});

const store = createStore(reducers, {}, applyMiddleware());

export default function App() {
  const [dimensions, setDimensions] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });

  useEffect(() => {
    const handleResize = () =>
      setDimensions({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <Provider store={store}>
      <div style={{ width: '100vw', height: '100vh', overflow: 'hidden' }}>
        <KeplerGl
          id="geopulse-map"
          mapboxApiAccessToken=""
          width={dimensions.width}
          height={dimensions.height}
        />
      </div>
    </Provider>
  );
}